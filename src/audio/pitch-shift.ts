import { StreamingWsola } from './wsola.ts';

export function validPitchSemitones(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= -12 && value <= 12;
}

// Time stretch at reciprocal speed, then resample with a low-pass windowed sinc.
// One shared frame clock and interpolation kernel keep stereo channels aligned.
export class StreamingPitchShift {
  private readonly factor: number;
  private readonly stretch?: StreamingWsola;
  private buffer = new Float32Array(0);
  private base = 0;
  private inputFrames = 0;
  private emittedFrames = 0;
  private finished = false;
  private readonly radius = 16;
  private readonly channels: number;
  private readonly phaseCount = 1024;
  private readonly kernels: Float32Array;

  constructor(sampleRate: number, channels: number, semitones: number, estimatedInputFrames: number) {
    if (!validPitchSemitones(semitones) || ![44100, 48000].includes(sampleRate) ||
      ![1, 2].includes(channels) || !Number.isSafeInteger(estimatedInputFrames) || estimatedInputFrames < 1) {
      throw new RangeError('Invalid pitch parameters');
    }
    this.channels = channels;
    this.factor = 2 ** (semitones / 12);
    this.kernels = this.buildKernels();
    if (semitones !== 0) this.stretch = new StreamingWsola(sampleRate, channels, 1 / this.factor, estimatedInputFrames);
  }

  get outputFrames() { return this.emittedFrames; }

  push(data: Float32Array, frames: number): Float32Array[] {
    if (this.finished) throw new Error('Pitch processor is already finished');
    if (!Number.isSafeInteger(frames) || frames < 0 || data.length !== frames * this.channels) {
      throw new RangeError('Invalid pitch input');
    }
    this.inputFrames += frames;
    if (!frames) return [];
    if (!this.stretch) {
      this.emittedFrames += frames;
      return [data];
    }
    const output: Float32Array[] = [];
    for (const chunk of this.stretch.push(data, frames)) {
      this.append(chunk);
      const block = this.drain(false);
      if (block.length) output.push(block);
    }
    return output;
  }

  finish(): Float32Array[] {
    if (this.finished) return [];
    this.finished = true;
    if (!this.stretch || !this.inputFrames) return [];
    const output: Float32Array[] = [];
    for (const chunk of this.stretch.finish(this.inputFrames)) {
      this.append(chunk);
      const block = this.drain(false);
      if (block.length) output.push(block);
    }
    const tail = this.drain(true);
    if (tail.length) output.push(tail);
    return output;
  }

  private append(chunk: Float32Array) {
    if (!chunk.length) return;
    const merged = new Float32Array(this.buffer.length + chunk.length);
    merged.set(this.buffer);
    merged.set(chunk, this.buffer.length);
    this.buffer = merged;
  }

  private buildKernels(): Float32Array {
    const taps = 2 * this.radius;
    const table = new Float32Array((this.phaseCount + 1) * taps);
    const cutoff = Math.min(1, 1 / this.factor);
    for (let phase = 0; phase <= this.phaseCount; phase++) {
      const fraction = phase / this.phaseCount;
      const offset = phase * taps;
      let sum = 0;
      for (let i = 0; i < taps; i++) {
        const distance = -this.radius + 1 + i - fraction;
        const x = Math.PI * distance * cutoff;
        const window = Math.abs(distance) < this.radius ? 0.5 + 0.5 * Math.cos(Math.PI * distance / this.radius) : 0;
        const weight = cutoff * (Math.abs(x) < 1e-10 ? 1 : Math.sin(x) / x) * window;
        table[offset + i] = weight;
        sum += weight;
      }
      for (let i = 0; i < taps; i++) table[offset + i] /= sum;
    }
    return table;
  }

  private drain(final: boolean): Float32Array {
    const end = this.base + this.buffer.length / this.channels;
    if (end === this.base) return new Float32Array(0);
    const startOutput = this.emittedFrames;
    const remaining = this.inputFrames - startOutput;
    const count = final ? remaining : Math.max(0, Math.min(remaining,
      Math.ceil((end - this.radius) / this.factor) - startOutput));
    if (!count) return new Float32Array(0);
    const output = new Float32Array(count * this.channels);
    const taps = 2 * this.radius;
    for (let frame = 0; frame < count; frame++) {
      const position = (startOutput + frame) * this.factor;
      const center = Math.floor(position);
      const phaseOffset = Math.round((position - center) * this.phaseCount) * taps;
      for (let channel = 0; channel < this.channels; channel++) {
        let value = 0;
        for (let i = 0; i < taps; i++) {
          const index = Math.max(this.base, Math.min(end - 1, center - this.radius + 1 + i));
          value += this.buffer[(index - this.base) * this.channels + channel] * this.kernels[phaseOffset + i];
        }
        output[frame * this.channels + channel] = Math.max(-1, Math.min(1, value));
      }
    }
    this.emittedFrames += count;
    const retainFrom = Math.max(this.base, Math.min(end - 1, Math.floor(this.emittedFrames * this.factor) - this.radius));
    if (retainFrom > this.base) {
      this.buffer = this.buffer.slice((retainFrom - this.base) * this.channels);
      this.base = retainFrom;
    }
    return output;
  }
}

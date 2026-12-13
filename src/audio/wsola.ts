type FrameBufferState = {
  data: Float32Array;
  head: number;
  frames: number;
  baseFrame: number;
};
class InterleavedFrameBuffer {
  private state: FrameBufferState;
  private readonly channels: number;
  constructor(channels: number) {
    this.channels = channels;
    this.state = { data: new Float32Array(8192 * channels), head: 0, frames: 0, baseFrame: 0 };
  }
  get endFrame() { return this.state.baseFrame + this.state.frames; }
  get startFrame() { return this.state.baseFrame; }
  append(data: Float32Array, frames: number) {
    if (!Number.isSafeInteger(frames) || frames < 0 || data.length !== frames * this.channels) {
      throw new RangeError('Invalid interleaved audio block');
    }
    let s = this.state;
    if (s.head + s.frames + frames > s.data.length / this.channels) this.compact();
    s = this.state;
    if (s.frames + frames > s.data.length / this.channels) {
      let capacity = s.data.length / this.channels;
      while (capacity < s.frames + frames) capacity *= 2;
      const next = new Float32Array(capacity * this.channels);
      next.set(s.data.subarray(s.head * this.channels, (s.head + s.frames) * this.channels));
      s.data = next;
      s.head = 0;
    }
    s.data.set(data, (s.head + s.frames) * this.channels);
    s.frames += frames;
  }
  get(frame: number, channel: number) {
    const index = frame - this.state.baseFrame;
    if (index < 0 || index >= this.state.frames) throw new RangeError('Audio frame is outside the streaming buffer');
    return this.state.data[(this.state.head + index) * this.channels + channel] ?? 0;
  }
  discardBefore(frame: number) {
    const s = this.state;
    const count = Math.min(s.frames, Math.max(0, frame - s.baseFrame));
    s.head += count;
    s.frames -= count;
    s.baseFrame += count;
    if (s.head > s.data.length / this.channels / 2) this.compact();
  }
  private compact() {
    const s = this.state;
    if (s.head === 0) return;
    s.data.copyWithin(0, s.head * this.channels, (s.head + s.frames) * this.channels);
    s.head = 0;
  }
}
export class StreamingWsola {
  private readonly windowFrames: number;
  private readonly overlapFrames: number;
  private readonly synthesisHop: number;
  private readonly analysisHop: number;
  private readonly searchRadius: number;
  private readonly buffer: InterleavedFrameBuffer;
  private readonly sampleRate: number;
  private readonly channels: number;
  private readonly speed: number;
  private targetFrames: number;
  private previousTail?: Float32Array;
  private expectedStart = 0;
  private initialized = false;
  private finished = false;
  private inputFrames = 0;
  private outputFrameCount = 0;
  constructor(
    sampleRate: number,
    channels: number,
    speed: number,
    totalInputFrames: number,
  ) {
    this.sampleRate = sampleRate;
    this.channels = channels;
    this.speed = speed;
    if (![1, 2].includes(channels) || ![44100, 48000].includes(sampleRate) ||
      !Number.isFinite(speed) || speed < 0.5 || speed > 2 ||
      !Number.isSafeInteger(totalInputFrames) || totalInputFrames < 1) {
      throw new RangeError('Invalid WSOLA parameters');
    }
    this.targetFrames = Math.max(1, Math.round(totalInputFrames / speed));
    this.windowFrames = totalInputFrames === 1
      ? 1
      : Math.min(Math.round(sampleRate * 0.04), Math.max(2, Math.floor(totalInputFrames / 2)));
    this.overlapFrames = this.windowFrames === 1 ? 0 : Math.max(1, Math.floor(this.windowFrames / 2));
    this.synthesisHop = Math.max(1, this.windowFrames - this.overlapFrames);
    this.analysisHop = this.synthesisHop * speed;
    this.searchRadius = this.overlapFrames === 0 ? 0
      : Math.min(Math.round(sampleRate * 0.005), Math.max(1, Math.floor(this.overlapFrames / 4)));
    this.buffer = new InterleavedFrameBuffer(channels);
  }
  get outputFrames() { return this.outputFrameCount; }
  push(data: Float32Array, frames: number): Float32Array[] {
    if (this.finished) throw new Error('WSOLA processor is already finished');
    this.buffer.append(data, frames);
    this.inputFrames += frames;
    if (this.speed === 1) return this.emit(data);
    return this.drain(false);
  }
  finish(actualInputFrames = this.inputFrames): Float32Array[] {
    if (this.finished) return [];
    this.finished = true;
    this.targetFrames = Math.max(1, Math.round(actualInputFrames / this.speed));
    const chunks: Float32Array[] = [];
    if (this.speed === 1) return chunks;
    if (this.windowFrames === 1) {
      const first = this.buffer.get(0, 0);
      const data = new Float32Array(this.targetFrames * this.channels);
      for (let frame = 0; frame < this.targetFrames; frame++) {
        for (let channel = 0; channel < this.channels; channel++) {
          data[frame * this.channels + channel] = channel === 0 ? first : this.buffer.get(0, channel);
        }
      }
      chunks.push(...this.emit(data));
      return chunks;
    }
    chunks.push(...this.drain(true));
    if (this.initialized && this.previousTail) {
      const tail = this.emit(this.previousTail);
      chunks.push(...tail);
    }
    if (this.outputFrameCount < this.targetFrames) {
      const source = this.previousTail;
      const sourceFrames = source ? source.length / this.channels : 0;
      if (source && sourceFrames > 0) {
        while (this.outputFrameCount < this.targetFrames) {
          const count = Math.min(sourceFrames, this.targetFrames - this.outputFrameCount);
          const fill = new Float32Array(count * this.channels);
          for (let frame = 0; frame < count; frame++) {
            for (let channel = 0; channel < this.channels; channel++) {
              fill[frame * this.channels + channel] = source[(frame % sourceFrames) * this.channels + channel] ?? 0;
            }
          }
          chunks.push(...this.emit(fill));
        }
      }
    }
    return chunks;
  }
  private emit(data: Float32Array): Float32Array[] {
    const frames = Math.floor(data.length / this.channels);
    const count = Math.min(frames, Math.max(0, this.targetFrames - this.outputFrameCount));
    if (count <= 0) return [];
    const output = count === frames ? data : data.slice(0, count * this.channels);
    this.outputFrameCount += count;
    return [output];
  }
  private drain(final: boolean): Float32Array[] {
    const chunks: Float32Array[] = [];
    if (!this.initialized) {
      if (this.buffer.endFrame < this.windowFrames) return chunks;
      const first = new Float32Array(this.synthesisHop * this.channels);
      for (let frame = 0; frame < this.synthesisHop; frame++) {
        for (let channel = 0; channel < this.channels; channel++) {
          first[frame * this.channels + channel] = this.buffer.get(frame, channel);
        }
      }
      chunks.push(...this.emit(first));
      this.previousTail = this.copyFrames(this.synthesisHop, this.overlapFrames);
      this.expectedStart = this.analysisHop;
      this.initialized = true;
    }
    while (this.outputFrameCount < this.targetFrames) {
      const expected = Math.round(this.expectedStart);
      const availableMax = this.buffer.endFrame - this.windowFrames;
      if (!final && expected + this.searchRadius > availableMax) break;
      const minStart = Math.max(this.buffer.startFrame, expected - this.searchRadius);
      const maxStart = Math.min(expected + this.searchRadius, availableMax);
      if (minStart > maxStart) break;
      const bestStart = this.findBestStart(minStart, maxStart, expected);
      const output = new Float32Array(this.synthesisHop * this.channels);
      const tail = this.previousTail!;
      for (let frame = 0; frame < this.overlapFrames; frame++) {
        const blend = this.overlapFrames <= 1 ? 0.5 : frame / (this.overlapFrames - 1);
        for (let channel = 0; channel < this.channels; channel++) {
          const previous = tail[frame * this.channels + channel] ?? 0;
          const current = this.buffer.get(bestStart + frame, channel);
          output[frame * this.channels + channel] = previous * (1 - blend) + current * blend;
        }
      }
      for (let frame = this.overlapFrames; frame < this.synthesisHop; frame++) {
        for (let channel = 0; channel < this.channels; channel++) {
          output[frame * this.channels + channel] = this.buffer.get(bestStart + frame, channel);
        }
      }
      chunks.push(...this.emit(output));
      this.previousTail = this.copyFrames(bestStart + this.synthesisHop, this.overlapFrames);
      this.expectedStart = bestStart + this.analysisHop;
      this.buffer.discardBefore(Math.max(0, Math.floor(this.expectedStart) - this.searchRadius));
    }
    return chunks;
  }
  private copyFrames(start: number, frames: number): Float32Array {
    const output = new Float32Array(frames * this.channels);
    for (let frame = 0; frame < frames; frame++) {
      for (let channel = 0; channel < this.channels; channel++) {
        output[frame * this.channels + channel] = this.buffer.get(start + frame, channel);
      }
    }
    return output;
  }
  private findBestStart(minStart: number, maxStart: number, expected: number): number {
    const reference = this.previousTail!;
    let referenceEnergy = 0;
    const stride = Math.max(1, Math.floor(this.overlapFrames / 256));
    for (let frame = 0; frame < this.overlapFrames; frame += stride) {
      for (let channel = 0; channel < this.channels; channel++) {
        const value = reference[frame * this.channels + channel] ?? 0;
        referenceEnergy += value * value;
      }
    }
    if (referenceEnergy < 1e-12) return Math.max(minStart, Math.min(maxStart, expected));
    const score = (start: number) => {
      let dot = 0, candidateEnergy = 0;
      for (let frame = 0; frame < this.overlapFrames; frame += stride) {
        for (let channel = 0; channel < this.channels; channel++) {
          const a = reference[frame * this.channels + channel] ?? 0;
          const b = this.buffer.get(start + frame, channel);
          dot += a * b;
          candidateEnergy += b * b;
        }
      }
      if (candidateEnergy < 1e-12) return -1;
      return dot / Math.sqrt(referenceEnergy * candidateEnergy);
    };
    let bestStart = Math.max(minStart, Math.min(maxStart, expected));
    let bestScore = score(bestStart);
    const consider = (start: number) => {
      const candidateScore = score(start);
      if (candidateScore > bestScore + 1e-8 ||
        (Math.abs(candidateScore - bestScore) <= 1e-8 && Math.abs(start - expected) < Math.abs(bestStart - expected))) {
        bestScore = candidateScore;
        bestStart = start;
      }
    };
    for (let start = minStart; start <= maxStart; start += 4) consider(start);
    consider(maxStart);
    const refineStart = Math.max(minStart, bestStart - 3);
    const refineEnd = Math.min(maxStart, bestStart + 3);
    for (let start = refineStart; start <= refineEnd; start++) consider(start);
    return bestStart;
  }
}

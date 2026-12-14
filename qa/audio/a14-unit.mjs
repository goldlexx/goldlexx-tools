import assert from 'node:assert/strict';
import { StreamingPitchShift, validPitchSemitones } from '../../src/audio/pitch-shift.ts';

assert.equal(validPitchSemitones(-12), true);
assert.equal(validPitchSemitones(12), true);
for (const value of [-13, 13, NaN, Infinity, '3', null]) assert.equal(validPitchSemitones(value), false);
const rate = 48000;
const frames = rate * 2;
const mono = Float32Array.from({ length: frames }, (_, i) => .4 * Math.sin(2 * Math.PI * 440 * i / rate));
function process(source, channels, semitones, blockSize = 4096) {
  const count = source.length / channels;
  const shifter = new StreamingPitchShift(rate, channels, semitones, count);
  const chunks = [];
  for (let i = 0; i < count; i += blockSize) {
    const part = source.subarray(i * channels, Math.min(count, i + blockSize) * channels);
    chunks.push(...shifter.push(part, part.length / channels));
  }
  chunks.push(...shifter.finish());
  assert.equal(shifter.finish().length, 0);
  assert.equal(shifter.outputFrames, count);
  const result = Float32Array.from(chunks.flatMap(chunk => Array.from(chunk)));
  assert.equal(result.length, source.length);
  assert.ok(result.every(x => Number.isFinite(x) && Math.abs(x) <= 1));
  return result;
}
function frequency(data, channels = 1) {
  let crossings = 0;
  const start = rate / 4, end = data.length / channels - rate / 4;
  for (let i = start + 1; i < end; i++) {
    if (data[(i - 1) * channels] <= 0 && data[i * channels] > 0) crossings++;
  }
  return crossings * rate / (end - start);
}
assert.deepEqual(process(mono, 1, 0), mono);
for (const shift of [-12, -5, 5, 12]) {
  const result = process(mono, 1, shift);
  const expected = 440 * 2 ** (shift / 12);
  assert.ok(Math.abs(frequency(result) - expected) < expected * .05, 'Unexpected frequency for ' + shift);
}
const stereo = new Float32Array(frames * 2);
for (let i = 0; i < frames; i++) stereo[i * 2] = mono[i];
const shifted = process(stereo, 2, 7);
assert.ok(shifted.every((x, i) => i % 2 === 0 || x === 0), 'Silent right channel must stay silent');
assert.ok(process(new Float32Array(24000), 1, -7).every(x => x === 0));
for (const length of [1, 2, 17, 100]) {
  for (const shift of [-12, 12]) process(new Float32Array(length).fill(.25), 1, shift);
}
assert.throws(() => new StreamingPitchShift(rate, 1, 13, frames), RangeError);
console.log('A14 pitch DSP tests passed');

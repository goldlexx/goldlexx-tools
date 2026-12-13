import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { cpus, totalmem } from 'node:os';
import { resolve } from 'node:path';

export const work = resolve('results');
export const profiles = { stereo: [48000, 2], mono: [44100, 1] };
export const codecs = { wav: 'pcm_s16le', mp3: 'mp3', flac: 'flac', vorbis: 'vorbis', opus: 'opus', m4a: 'aac' };
const encoders = { mp3: 'libmp3lame', flac: 'flac', opus: 'libopus', vorbis: 'libvorbis', m4a: 'aac' };
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || 'ffprobe';
const cmd = (tool, args, encoding) => execFileSync(tool, args, { encoding, maxBuffer: 128 * 1024 ** 2, windowsHide: true });
export const fixture = (profile, format) => resolve(work, profile + (['opus', 'vorbis'].includes(format) ? '-' + format + '.ogg' : '.' + format));
export const longFile = resolve(work, 'long.wav'), bad = resolve(work, 'corrupt.wav'), disguised = resolve(work, 'disguised.wav');

function waveform(rate, channels, duration) {
  const count = rate * duration;
  const wave = Buffer.alloc(44 + count * channels * 2);
  wave.write('RIFF', 0);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(channels, 22);
  wave.writeUInt32LE(rate, 24);
  wave.writeUInt32LE(rate * channels * 2, 28);
  wave.writeUInt16LE(channels * 2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(wave.length - 44, 40);
  for (let frame = 0; frame < count; frame++) {
    const t = frame / rate;
    for (let channel = 0; channel < channels; channel++) {
      const phase = 2 * Math.PI * ((440 + channel * 213) * t + 5 * t * t);
      const envelope = Math.min(1, t * 100, (duration - t) * 100);
      const sample = t < 0.1 ? 0 : envelope * (0.32 * Math.sin(phase) + 0.06 * Math.sin(phase * 2.71));
      const impulse = frame === rate * 2 ? 0.42 : 0;
      wave.writeInt16LE(Math.round((sample + impulse) * 32767), 44 + (frame * channels + channel) * 2);
    }
  }
  return wave;
}

export async function makeFixtures() {
  const ff = (...args) => cmd(ffmpeg, ['-nostdin', '-y', '-v', 'error', ...args]);
  await mkdir(work, { recursive: true });
  for (const [profile, [rate, channels]] of Object.entries(profiles)) {
    const source = fixture(profile, 'wav');
    await writeFile(source, waveform(rate, channels, 3));
    for (const [format, codec] of Object.entries(encoders)) {
      const args = format === 'mp3' ? ['-q:a', '3'] : format === 'm4a' ? ['-b:a', '96k'] : [];
      ff('-i', source, '-c:a', codec, ...args, fixture(profile, format));
    }
  }
  ff('-i', fixture('mono', 'wav'), '-ar', '48000', fixture('mono-resampled', 'wav'));
  await writeFile(longFile, waveform(48000, 2, 600));
  await writeFile(bad, Buffer.from('RIFFx\x00\x00\x00WAVEfmt '));
  await writeFile(disguised, await readFile(fixture('stereo', 'mp3')));
}

export function environment() {
  const tools = [ffmpeg, ffprobe].map(tool => cmd(tool, ['-version'], 'utf8').split(/\r?\n/, 1)[0]);
  return { node: process.version, os: process.platform, arch: process.arch, cpu: cpus()[0].model, hostMemory: totalmem(), tools };
}

export function inspect(path, format, channels, duration, sampleRate) {
  const probe = JSON.parse(cmd(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], 'utf8'));
  const [stream] = probe.streams;
  assert.equal(probe.streams.length, 1);
  assert.equal(stream.codec_name, codecs[format]);
  assert.ok(probe.format.format_name.split(',').includes({ opus: 'ogg', vorbis: 'ogg', m4a: 'mp4' }[format] ?? format));
  assert.equal(stream.channels, channels);
  assert.equal(Number(stream.sample_rate), sampleRate);
  const seconds = Number(probe.format.duration);
  assert.ok(Math.abs(seconds - duration) < 0.09, 'duration ' + seconds + ', expected ' + duration);
  return { seconds, channels, sampleRate, codec: stream.codec_name };
}

export function pcm(path) {
  return cmd(ffmpeg, ['-nostdin', '-v', 'error', '-xerror', '-i', path, '-map', '0:a:0', '-f', 's16le', '-']);
}

export function quality(actual, reference, channels, exact) {
  const a = pcm(actual), b = pcm(reference);
  const frames = Math.min(a.length, b.length) / (channels * 2);
  const step = channels * 2;
  let peak = 0, tail = 0, clipped = 0;
  for (let i = 0; i < a.length; i += 2) {
    const value = Math.abs(a.readInt16LE(i));
    peak = Math.max(peak, value);
    clipped += Number(value >= 32767);
    if (i > a.length * 0.9) tail = Math.max(tail, value);
  }
  assert.ok(peak > 1000 && tail > 1000 && clipped === 0, 'invalid peak, ending or clipping');
  if (exact) assert.ok(a.equals(b), 'lossless PCM mismatch');
  let best = { correlation: -1 };
  if (!exact) {
    for (let lag = -4096; lag <= 4096; lag++) {
      let sumA = 0, sumB = 0, dot = 0;
      for (let frame = 5000; frame < frames - 5000; frame += 271) {
        for (let channel = 0; channel < channels; channel++) {
          const x = a.readInt16LE((frame + lag) * step + channel * 2);
          const y = b.readInt16LE(frame * step + channel * 2);
          sumA += x * x;
          sumB += y * y;
          dot += x * y;
        }
      }
      const correlation = dot / Math.sqrt(sumA * sumB);
      if (correlation > best.correlation) best = { correlation, lag };
    }
    assert.ok(best.correlation > 0.95, 'PCM correlation ' + best.correlation);
  }
  return { peak, clipped, tail, frames: a.length / step, exact, ...(!exact && best) };
}

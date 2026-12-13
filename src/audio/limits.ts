import type { AudioErrorCode, AudioInputProfile } from './contracts.ts';
export const MiB = 1024 ** 2;
// Conservative A1 development limits, not calibrated for physical phones yet.
export const audioLimits = Object.freeze({
  inputBytes: 128 * MiB,
  opfsSeconds: 600,
  bufferSeconds: 60,
  bufferBytes: 16 * MiB,
  opfsBytes: 128 * MiB,
  maxMergeFiles: 8,
});
export function checkInputSizes(sizes: readonly number[], merge = false): AudioErrorCode | null {
  if (sizes.length < (merge ? 2 : 1) || sizes.length > (merge ? audioLimits.maxMergeFiles : 1)) return 'input-invalid';
  let total = 0;
  for (const bytes of sizes) {
    if (!Number.isSafeInteger(bytes) || bytes <= 0) return 'input-invalid';
    total += bytes;
    if (total > audioLimits.inputBytes) return 'limits';
  }
  return null;
}
export function wavPcm16Bytes(frames: number, channels: number): number {
  if (!Number.isSafeInteger(frames) || frames < 0 || (channels !== 1 && channels !== 2)) throw new RangeError('Invalid WAV profile');
  const bytes = 44 + frames * channels * 2;
  if (!Number.isSafeInteger(bytes) || bytes > 0xffffffff) throw new RangeError('WAV size overflow');
  return bytes;
}
export function checkBaselineWav(profile: AudioInputProfile, storage: 'opfs' | 'buffer'): AudioErrorCode | null {
  const { durationSeconds, sampleRate, channels } = profile;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 'input-invalid';
  if ((sampleRate !== 44100 && sampleRate !== 48000) || (channels !== 1 && channels !== 2)) return 'codec-unavailable';
  const maxDuration = storage === 'opfs' ? audioLimits.opfsSeconds : audioLimits.bufferSeconds;
  if (durationSeconds > maxDuration) return 'limits';
  const bytes = wavPcm16Bytes(Math.ceil(durationSeconds * sampleRate), channels);
  return bytes > (storage === 'opfs' ? audioLimits.opfsBytes : audioLimits.bufferBytes) ? 'limits' : null;
}

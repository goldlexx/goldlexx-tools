import type { AudioErrorCode, AudioInputProfile, AudioStorage } from './contracts.ts';
export const MiB = 1024 ** 2;
export const audioLimits = Object.freeze({
  inputBytes: 128 * MiB,
  mergeInputBytes: 128 * MiB,
  mergeFiles: 20,
  opfsSeconds: 600,
  bufferSeconds: 60,
  bufferBytes: 16 * MiB,
  opfsBytes: 128 * MiB,
});
export function checkTrimRange(startSeconds: number, endSeconds: number, durationSeconds: number): AudioErrorCode | null {
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || !Number.isFinite(durationSeconds) ||
    startSeconds < 0 || endSeconds <= startSeconds || durationSeconds <= 0 || endSeconds > durationSeconds + 0.000001) {
    return 'invalid-range';
  }
  return null;
}
export function checkMergeInputs(files: readonly Pick<File,'size'>[]): AudioErrorCode | null {
  if (files.length < 2 || files.length > audioLimits.mergeFiles) return 'limits';
  let totalBytes = 0;
  for (const file of files) {
    const error = checkInputSize(file.size);
    if (error) return error;
    totalBytes += file.size;
    if (totalBytes > audioLimits.mergeInputBytes) return 'limits';
  }
  return null;
}
export function checkInputSize(bytes: number): AudioErrorCode | null {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) return 'input-invalid';
  return bytes > audioLimits.inputBytes ? 'limits' : null;
}
export function outputByteLimit(storage: AudioStorage): number {
  return storage === 'opfs' ? audioLimits.opfsBytes : audioLimits.bufferBytes;
}
export function checkOutputSize(bytes: number, storage: AudioStorage): AudioErrorCode | null {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return 'limits';
  return bytes > outputByteLimit(storage) ? 'limits' : null;
}
export function checkConversionProfile(profile: Pick<AudioInputProfile,'durationSeconds'|'sampleRate'|'channels'>): AudioErrorCode | null {
  const { durationSeconds, sampleRate, channels } = profile;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 'input-invalid';
  if (!isSupportedPcmRate(sampleRate) || (channels !== 1 && channels !== 2)) return 'codec-unavailable';
  return durationSeconds > 24 * 60 * 60 ? 'limits' : null;
}
export function wavPcm16Bytes(frames: number, channels: number): number {
  if (!Number.isSafeInteger(frames) || frames < 0 || (channels !== 1 && channels !== 2)) throw new RangeError('Invalid WAV profile');
  const bytes = 44 + frames * channels * 2;
  if (!Number.isSafeInteger(bytes) || bytes > 0xffffffff) throw new RangeError('WAV size overflow');
  return bytes;
}
// Standard mono/stereo PCM sample rates; individual encoders and DSP operations retain their own checks.
export const pcmSampleRates=Object.freeze([8000,11025,12000,16000,22050,24000,32000,44100,48000,88200,96000,192000]);
export function isSupportedPcmRate(rate:number):boolean{return pcmSampleRates.includes(rate);}
export function pcmFrameCountForDuration(durationSeconds:number,sampleRate:number):number {
  if(!Number.isFinite(durationSeconds)||durationSeconds<0||!Number.isSafeInteger(sampleRate)||sampleRate<=0)throw new RangeError('Invalid audio duration or sample rate');
  const exactFrames=durationSeconds*sampleRate;
  if(!Number.isFinite(exactFrames)||exactFrames>Number.MAX_SAFE_INTEGER)throw new RangeError('Audio frame count overflow');
  const nearestFrame=Math.round(exactFrames);
  const tolerance=Math.min(1e-4,Number.EPSILON*Math.max(1,Math.abs(exactFrames))*8);
  return Math.abs(exactFrames-nearestFrame)<=tolerance?nearestFrame:Math.ceil(exactFrames);
}
export function checkBaselineWav(profile: Pick<AudioInputProfile,'durationSeconds'|'sampleRate'|'channels'>, storage: AudioStorage): AudioErrorCode | null {
  const profileError = checkConversionProfile(profile);
  if (profileError) return profileError;
  const { durationSeconds, sampleRate, channels } = profile;
  const maxDuration = storage === 'opfs' ? audioLimits.opfsSeconds : audioLimits.bufferSeconds;
  if (durationSeconds > maxDuration) return 'limits';
  const bytes = wavPcm16Bytes(pcmFrameCountForDuration(durationSeconds,sampleRate), channels);
  return checkOutputSize(bytes, storage);
}
export function checkConversionOutputProfile(
  profile: Pick<AudioInputProfile,'durationSeconds'|'sampleRate'|'channels'>,
  storage: AudioStorage,
  format: 'wav'|'compressed',
): AudioErrorCode | null {
  return format === 'wav' ? checkBaselineWav(profile,storage) : checkConversionProfile(profile);
}
export function safeAudioBaseName(name: string): string {
  const leaf = name.replace(/\\/g, '/').split('/').pop() ?? '';
  const base = leaf.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^\.+/, '').replace(/^-+|-+$/g, '').slice(0, 60);
  return base || 'audio';
}

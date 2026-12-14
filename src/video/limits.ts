export const videoLimits = Object.freeze({
  maxInputBytes: 8 * 1024 ** 3,
  maxTracks: 32,
  frameRateProbePackets: 256,
  workerTimeoutMs: 60_000,
  conversionTimeoutMs: 30 * 60_000,
  cancelGraceMs: 1_500,
  maxOutputBytes: 8 * 1024 ** 3,
  maxMemoryOutputBytes: 64 * 1024 ** 2,
  opfsTempPrefix: 'goldlexx-video-tmp-',
});

export type VideoInputErrorCode = 'input-invalid' | 'limits';

export function checkVideoInput(file: Pick<File, 'size'>): VideoInputErrorCode | null {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return 'input-invalid';
  if (file.size > videoLimits.maxInputBytes) return 'limits';
  return null;
}

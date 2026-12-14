export const videoLimits = Object.freeze({
  maxInputBytes: 8 * 1024 ** 3,
  maxTracks: 32,
  frameRateProbePackets: 256,
  workerTimeoutMs: 60_000,
  cancelGraceMs: 1_500,
});

export type VideoInputErrorCode = 'input-invalid' | 'limits';

export function checkVideoInput(file: Pick<File, 'size'>): VideoInputErrorCode | null {
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return 'input-invalid';
  if (file.size > videoLimits.maxInputBytes) return 'limits';
  return null;
}

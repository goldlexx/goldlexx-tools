export type VolumeGainResult = {
  requestedGain: number;
  appliedGain: number;
  sourcePeakDb: number;
  outputPeakDb: number;
  clippingPrevented: boolean;
};
export function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) throw new RangeError('Gain in dB must be finite');
  return 10 ** (db / 20);
}
export function linearToDb(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Linear amplitude must be finite and non-negative');
  return value === 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(value);
}
export function resolveVolumeGain(
  sourcePeak: number,
  gainDb: number,
  normalizePeak: boolean,
  targetPeakDb: number,
  protectClipping: boolean,
): VolumeGainResult {
  if (!Number.isFinite(sourcePeak) || sourcePeak < 0 || sourcePeak > 16) throw new RangeError('Invalid source peak');
  if (!Number.isFinite(gainDb) || gainDb < -24 || gainDb > 24) throw new RangeError('Gain must be between -24 and +24 dB');
  if (!Number.isFinite(targetPeakDb) || targetPeakDb < -12 || targetPeakDb > -0.1) throw new RangeError('Target peak must be between -12 and -0.1 dBFS');
  const normalizationGain = normalizePeak && sourcePeak > 0 ? dbToLinear(targetPeakDb) / sourcePeak : 1;
  const requestedGain = normalizationGain * dbToLinear(gainDb);
  const ceiling = dbToLinear(-0.1);
  const safeGain = protectClipping && sourcePeak > 0 ? ceiling / sourcePeak : Number.POSITIVE_INFINITY;
  const appliedGain = Math.min(requestedGain, safeGain);
  const outputPeak = Math.min(1, sourcePeak * appliedGain);
  return {
    requestedGain,
    appliedGain,
    sourcePeakDb: linearToDb(sourcePeak),
    outputPeakDb: linearToDb(outputPeak),
    clippingPrevented: appliedGain + 1e-12 < requestedGain,
  };
}

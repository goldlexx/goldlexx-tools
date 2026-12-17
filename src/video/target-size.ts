const minVideoRate = 64_000;
const maxVideoRate = 80_000_000;
export const initialAudioRate = 128_000;
export type TargetRates = { video: number; audio: number };

export function initialVideoRate(target: number, duration: number, sound: boolean): number | undefined {
  const rate = Math.floor(target * 8 * .94 / duration) - (sound ? initialAudioRate : 0);
  return Number.isSafeInteger(target) && target >= 10_000 && target <= 500_000_000 &&
    duration > 0 && rate >= minVideoRate && rate <= maxVideoRate ? rate : undefined;
}

export type TargetBreakdown = { video: number; audio: number; container: number; channels: number };

export function retryRates(target: number, measured: TargetBreakdown, first: TargetRates): TargetRates | undefined {
  const { video, audio, container, channels } = measured;
  if (![target, video, audio, container, channels, first.video, first.audio].every(Number.isFinite) ||
      target <= 0 || video <= 0 || audio < 0 || container < 0 ||
      video + audio + container <= target || first.video < minVideoRate) return;
  let audioRate = first.audio;
  let audioBudget = audio;
  if (audio > target / 4 && (channels === 1 || channels === 2)) {
    const floor = channels === 1 ? 64_000 : 96_000;
    audioRate = Math.min(first.audio, Math.max(floor, Math.floor(first.audio * target * .33 / audio)));
    audioBudget = audio * audioRate / first.audio;
  }
  const availableVideo = (target - container - audioBudget) * .90;
  if (availableVideo <= 0) return;
  const videoRate = Math.max(minVideoRate, Math.min(first.video, Math.floor(first.video * availableVideo / video)));
  if (videoRate >= first.video && audioRate >= first.audio) return;
  return { video: videoRate, audio: audioRate };
}

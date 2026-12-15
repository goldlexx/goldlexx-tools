import type { VideoResize } from './contracts.ts';

export const resizeLimits = Object.freeze({ maxSide: 4096, maxPixels: 4096 * 2160 });

export function isValidVideoResize(value: VideoResize): boolean {
  const { width, height, fit } = value;
  return Number.isSafeInteger(width) && Number.isSafeInteger(height)
    && width >= 2 && height >= 2 && width % 2 === 0 && height % 2 === 0
    && width <= resizeLimits.maxSide && height <= resizeLimits.maxSide
    && width * height <= resizeLimits.maxPixels
    && ['contain', 'cover', 'fill'].includes(fit);
}

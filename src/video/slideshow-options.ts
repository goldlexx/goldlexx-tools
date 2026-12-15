import type { SlideshowOptions } from './contracts.ts';
export const slideshowLimits = { maxFiles: 20, maxFileBytes: 20 * 1024 ** 2, maxTotalBytes: 100 * 1024 ** 2, maxSeconds: 60, maxPhotoPixels: 40_000_000, maxOutputBytes: 64 * 1024 ** 2 } as const;
export function isValidSlideshowOptions(options: SlideshowOptions) {
  return Number.isInteger(options.secondsPerPhoto) && options.secondsPerPhoto >= 1 && options.secondsPerPhoto <= 5 &&
    ['1280x720', '720x1280', '1080x1080', '1920x1080', '1080x1920'].includes(options.width + 'x' + options.height) &&
    (options.fit === 'contain' || options.fit === 'cover');
}
export function checkSlideshowFiles(files: readonly Pick<File, 'size'>[]) {
  return files.length >= 2 && files.length <= slideshowLimits.maxFiles && files.every(file => Number.isSafeInteger(file.size) && file.size > 0 && file.size <= slideshowLimits.maxFileBytes) && files.reduce((total, file) => total + file.size, 0) <= slideshowLimits.maxTotalBytes;
}

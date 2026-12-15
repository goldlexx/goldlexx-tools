import type { SplitOptions } from './contracts.ts';
export function planVideoSplit(duration: number, options: SplitOptions): { start: number; end: number }[] {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 120.001) throw new RangeError('duration');
  let marks: number[];
  if (options.mode === 'count') {
    if (!Number.isInteger(options.count) || options.count < 2 || options.count > 10) throw new RangeError('count');
    marks = Array.from({ length: options.count - 1 }, (_, i) => duration * (i + 1) / options.count);
  } else if (options.mode === 'interval') {
    if (!Number.isFinite(options.seconds) || options.seconds < 0.25 || options.seconds >= duration) throw new RangeError('interval');
    const count = Math.ceil(duration / options.seconds - 1e-8);
    if (count < 2 || count > 10) throw new RangeError('count');
    marks = Array.from({ length: count - 1 }, (_, i) => options.seconds * (i + 1));
  } else if (options.mode === 'marks' && Array.isArray(options.marks)) {
    if (options.marks.length < 1 || options.marks.length > 9) throw new RangeError('count');
    marks = options.marks;
  } else throw new RangeError('mode');
  const boundaries = [0, ...marks, duration];
  return boundaries.slice(1).map((end, i) => {
    const start = boundaries[i];
    if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 0.25 - 1e-8) throw new RangeError('boundary');
    return { start, end };
  });
}

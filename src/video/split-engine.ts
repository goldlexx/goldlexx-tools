import type { SplitOptions, SplitPart, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { convertVideo } from './conversion-engine.ts';
import { releaseVideoOutput } from './output-storage.ts';
import { planVideoSplit } from './split-options.ts';

export async function releaseSplitParts(parts: SplitPart[]) {
  await Promise.all(parts.map(part => releaseVideoOutput(part.result.temporaryEntry)));
}
export async function splitVideo(file: File, format: VideoOutputFormatId, options: SplitOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<SplitPart[]> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  if (!file.size || !['mp4', 'webm'].includes(format)) throw new VideoEngineError('input-invalid');
  if (file.size > 32 * 1024 ** 2) throw new VideoEngineError('limits');
  abort();
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  abort();
  const input = new media.Input({ source: new media.BlobSource(file, { maxCacheSize: 2 * 1024 ** 2 }), formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS] });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  let duration: number;
  try {
    progress({ phase: 'probe' });
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    const videos = await input.getVideoTracks(), audios = await input.getAudioTracks();
    if (!videos.length) throw new VideoEngineError('input-invalid');
    const tracks = [...videos, ...audios];
    const [first, end] = await Promise.all([input.getFirstTimestamp(tracks), input.computeDuration(tracks)]);
    abort();
    duration = end - first;
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('input-invalid');
  } finally { signal.removeEventListener('abort', dispose); dispose(); }
  if (!Number.isFinite(duration) || duration <= 0) throw new VideoEngineError('input-invalid');
  if (duration > 120.001) throw new VideoEngineError('limits');
  let ranges: ReturnType<typeof planVideoSplit>;
  try { ranges = planVideoSplit(duration, options); } catch { throw new VideoEngineError('trim-range'); }
  const parts: SplitPart[] = [];
  let total = 0;
  try {
    for (const [i, range] of ranges.entries()) {
      abort();
      const result = await convertVideo(file, format, signal, value => progress({ phase: 'convert', value: (i + (value.value ?? 0)) / ranges.length }), { trim: range });
      parts.push({ ...range, result });
      total += result.size;
      if (total > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
      const stem = file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
      result.fileName = stem + '-part-' + String(i + 1).padStart(2, '0') + '.' + format;
      progress({ phase: 'convert', value: (i + 1) / ranges.length });
    }
    abort();
    return parts;
  } catch (error) {
    await releaseSplitParts(parts);
    throw error;
  }
}

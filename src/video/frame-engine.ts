import type { FrameOptions, FrameResult, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { checkVideoInput } from './limits.ts';
import { resizeLimits } from './resize-options.ts';

export async function extractVideoFrame(file: File, options: FrameOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<FrameResult> {
  const checkAbort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  const error = checkVideoInput(file);
  if (error) throw new VideoEngineError(error);
  if (!Number.isFinite(options.time) || options.time < 0) throw new VideoEngineError('frame-range');
  if (options.format !== 'png' && options.format !== 'jpeg') throw new VideoEngineError('input-invalid');
  checkAbort();
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  checkAbort();
  const input = new media.Input({ source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }), formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS] });
  let disposed = false;
  const dispose = () => { if (!disposed) { disposed = true; input.dispose(); } };
  signal.addEventListener('abort', dispose, { once: true });
  try {
    progress({ phase: 'probe' });
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new VideoEngineError('input-invalid');
    const [width, height, first, canDecode] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(), track.canDecode()]);
    checkAbort();
    if (!canDecode) throw new VideoEngineError('codec-unavailable');
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > resizeLimits.maxSide || height > resizeLimits.maxSide || width * height > resizeLimits.maxPixels) throw new VideoEngineError('output-limit');
    progress({ phase: 'duration' });
    const end = await track.getDurationFromMetadata() ?? await track.computeDuration();
    const requested = first + options.time;
    if (!Number.isFinite(requested) || !Number.isFinite(end) || requested >= end) throw new VideoEngineError('frame-range');
    checkAbort();
    progress({ phase: 'convert' });
    const frame = await new media.CanvasSink(track).getCanvas(requested);
    checkAbort();
    if (!frame) throw new VideoEngineError('frame-range');
    const canvas = frame.canvas;
    if (!(canvas instanceof OffscreenCanvas)) throw new VideoEngineError('conversion-failed');
    const type = options.format === 'png' ? 'image/png' : 'image/jpeg';
    progress({ phase: 'finalize' });
    const blob = await canvas.convertToBlob({ type, quality: 0.92 });
    checkAbort();
    if (!blob.size || blob.type !== type) throw new VideoEngineError('conversion-failed');
    const timestamp = Math.max(0, frame.timestamp - first);
    const stem = file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
    return { file: new File([blob], stem + '-frame-' + timestamp.toFixed(3) + (options.format === 'png' ? '.png' : '.jpg'), { type }), width: canvas.width, height: canvas.height, timestamp };
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('conversion-failed');
  } finally {
    signal.removeEventListener('abort', dispose);
    dispose();
  }
}

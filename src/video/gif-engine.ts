import type { GifOptions, GifResult, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { checkVideoInput } from './limits.ts';

export async function createVideoGif(file: File, options: GifOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<GifResult> {
  const checkAbort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  const error = checkVideoInput(file);
  if (error) throw new VideoEngineError(error);
  if (!Number.isFinite(options.time) || options.time < 0 || ![5, 10, 15].includes(options.fps) || ![320, 480, 640].includes(options.maxSide) || (options.duration !== undefined && (!Number.isFinite(options.duration) || options.duration < 0.1 || options.duration > 10))) throw new VideoEngineError('gif-range');
  checkAbort();
  progress({ phase: 'engine' });
  const [media, encoder] = await Promise.all([import('mediabunny'), import('./vendor/gifenc/index.js')]).catch(() => { throw new VideoEngineError('engine-load'); });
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
    const [w, h, first, canDecode] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(), track.canDecode()]);
    checkAbort();
    if (!canDecode) throw new VideoEngineError('codec-unavailable');
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 || w > 8192 || h > 8192 || w * h > 4096 * 2160) throw new VideoEngineError('output-limit');
    progress({ phase: 'duration' });
    const metadataEnd = await track.getDurationFromMetadata();
    const end = metadataEnd !== null && metadataEnd > first ? metadataEnd : await track.computeDuration();
    const start = first + options.time, remaining = end - start;
    if (!Number.isFinite(remaining) || remaining < 0.1 || (options.duration !== undefined && options.duration > remaining + 0.001)) throw new VideoEngineError('gif-range');
    const duration = Math.min(remaining, options.duration ?? 10);
    const scale = Math.min(1, options.maxSide / Math.max(w, h));
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
    const frameCount = Math.max(1, Math.ceil(duration * options.fps - 1e-8));
    const timestamps = Array.from({ length: frameCount }, (_, i) => start + i / options.fps);
    const sink = new media.CanvasSink(track, { width, height, fit: 'contain', poolSize: 1 });
    const gif = encoder.GIFEncoder();
    let count = 0, elapsedMs = 0;
    for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
      checkAbort();
      if (!frame || !(frame.canvas instanceof OffscreenCanvas)) throw new VideoEngineError('conversion-failed');
      const ctx = frame.canvas.getContext('2d');
      if (!ctx) throw new VideoEngineError('conversion-failed');
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const palette = encoder.quantize(rgba, 256);
      const indices = encoder.applyPalette(rgba, palette);
      const targetMs = Math.round(Math.min(duration, (count + 1) / options.fps) * 100) * 10;
      const delay = Math.max(20, targetMs - elapsedMs);
      gif.writeFrame(indices, width, height, { palette, delay, repeat: 0 });
      elapsedMs += delay;
      count++;
      if (gif.bytesView().byteLength > 32 * 1024 ** 2) throw new VideoEngineError('output-limit');
      progress({ phase: 'convert', value: count / frameCount });
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    checkAbort();
    if (count !== frameCount) throw new VideoEngineError('conversion-failed');
    progress({ phase: 'finalize' });
    gif.finish();
    const bytes = new Uint8Array(gif.bytes());
    if (bytes.byteLength > 32 * 1024 ** 2) throw new VideoEngineError('output-limit');
    const stem = file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
    return { file: new File([bytes], stem + '.gif', { type: 'image/gif' }), width, height, duration: elapsedMs / 1000, frameCount: count };
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('conversion-failed');
  } finally {
    signal.removeEventListener('abort', dispose);
    dispose();
  }
}

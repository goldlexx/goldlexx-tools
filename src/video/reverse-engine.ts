import type { VideoConversionResult, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { checkVideoInput } from './limits.ts';

export async function reverseVideo(file: File, formatId: VideoOutputFormatId, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  const error = checkVideoInput(file);
  if (error) throw new VideoEngineError(error);
  if (formatId !== 'mp4' && formatId !== 'webm') throw new VideoEngineError('input-invalid');
  abort();
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  abort();
  const input = new media.Input({ source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }), formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS] });
  let output: InstanceType<typeof media.Output> | undefined;
  let success = false, overLimit = false, disposed = false;
  const dispose = () => { if (!disposed) { disposed = true; input.dispose(); } };
  const cancel = () => { dispose(); if (output) void output.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const frames: ImageBitmap[] = [];
  const clearFrames = () => { for (const frame of frames) frame.close(); frames.length = 0; };
  try {
    progress({ phase: 'probe' });
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new VideoEngineError('input-invalid');
    const [w, h, first, canDecode] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(), track.canDecode()]);
    abort();
    if (!canDecode) throw new VideoEngineError('codec-unavailable');
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 || w > 8192 || h > 8192 || w * h > 4096 * 2160) throw new VideoEngineError('limits');
    progress({ phase: 'duration' });
    const [end, metrics] = await Promise.all([track.computeDuration(), track.computeFrameRateMetrics({ targetPacketCount: 128 }).catch(() => null)]);
    const duration = end - first;
    if (!Number.isFinite(duration) || duration <= 0) throw new VideoEngineError('input-invalid');
    if (duration > 30.001) throw new VideoEngineError('limits');
    const scale = Math.min(1, 1280 / Math.max(w, h));
    const width = Math.max(2, Math.floor(w * scale / 2) * 2), height = Math.max(2, Math.floor(h * scale / 2) * 2);
    // Sample on an evenly spaced time grid. Very low source rates still get at least
    // one frame, and the final duration is preserved by the output timestamp grid.
    const measured = metrics?.bestGuessFrameRate;
    const fps = typeof measured === 'number' && Number.isFinite(measured) && measured > 0 ? Math.min(30, Math.max(1, measured)) : 25;
    const count = Math.max(1, Math.min(900, Math.ceil(duration * fps - 1e-8)));
    const step = duration / count;
    const batchSize = Math.max(1, Math.floor(16 * 1024 ** 2 / (width * height * 4)));
    progress({ phase: 'capabilities' });
    const candidates: ('avc' | 'vp9' | 'vp8')[] = formatId === 'mp4' ? ['avc'] : ['vp9', 'vp8'];
    const codec = (await media.getEncodableVideoCodecs(candidates, { width, height, frameRate: count / duration }))[0];
    if (!codec) throw new VideoEngineError('codec-unavailable');
    abort();
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new VideoEngineError('conversion-failed');
    const format = formatId === 'mp4' ? new media.Mp4OutputFormat() : new media.WebMOutputFormat();
    const target = new media.BufferTarget();
    output = new media.Output({ format, target });
    const source = new media.CanvasSource(canvas, { codec, bitrate: media.QUALITY_MEDIUM });
    output.addVideoTrack(source);
    target.on('write', ({ end }) => { if (end > 64 * 1024 ** 2 && !overLimit) { overLimit = true; void output?.cancel().catch(() => undefined); } });
    await output.start();
    let written = 0;
    for (let high = count; high > 0; high -= batchSize) {
      abort();
      const low = Math.max(0, high - batchSize);
      // Decode each small interval forwards, then encode its frames in reverse order.
      const timestamps = Array.from({ length: high - low }, (_, i) => first + (low + i + 0.5) * step);
      const sink = new media.CanvasSink(track, { width, height, fit: 'contain', poolSize: 1 });
      for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
        abort();
        if (!frame) throw new VideoEngineError('conversion-failed');
        frames.push(await createImageBitmap(frame.canvas));
      }
      if (frames.length !== high - low) throw new VideoEngineError('conversion-failed');
      while (frames.length) {
        abort();
        const frame = frames.pop()!;
        try {
          ctx.drawImage(frame, 0, 0);
          await source.add(written * step, step);
        } finally { frame.close(); }
        written++;
        if (overLimit) throw new VideoEngineError('output-limit');
        progress({ phase: 'convert', value: written / count });
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }
    abort();
    progress({ phase: 'finalize', value: 1 });
    await output.finalize();
    abort();
    if (overLimit || (target.buffer?.byteLength ?? 0) > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
    if (!target.buffer?.byteLength) throw new VideoEngineError('conversion-failed');
    const name = (file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video') + '-reversed' + format.fileExtension;
    const result = new File([target.buffer], name, { type: format.mimeType });
    success = true;
    return { file: result, fileName: name, format: formatId, mimeType: format.mimeType, videoCodec: codec, audioCodec: null, size: result.size };
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (overLimit) throw new VideoEngineError('output-limit');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('conversion-failed');
  } finally {
    signal.removeEventListener('abort', cancel);
    clearFrames(); dispose();
    if (!success) await output?.cancel().catch(() => undefined);
  }
}

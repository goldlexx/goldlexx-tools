import type { VideoConversionResult, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';

type GifDecoder = {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
  completed: Promise<void>;
  decode(options: { frameIndex: number }): Promise<{ image: VideoFrame }>;
  close(): void;
};
type GifDecoderConstructor = new (options: { data: ArrayBuffer; type: string }) => GifDecoder;

export async function convertGifToVideo(file: File, formatId: VideoOutputFormatId, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  if (!file.size) throw new VideoEngineError('input-invalid');
  if (file.size > 32 * 1024 ** 2) throw new VideoEngineError('limits');
  if (formatId !== 'mp4' && formatId !== 'webm') throw new VideoEngineError('input-invalid');
  abort();
  const Decoder = (globalThis as unknown as { ImageDecoder?: GifDecoderConstructor }).ImageDecoder;
  if (!Decoder || typeof OffscreenCanvas === 'undefined') throw new VideoEngineError('codec-unavailable');
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  abort();
  let decoder: GifDecoder | undefined;
  let output: InstanceType<typeof media.Output> | undefined;
  let success = false, overLimit = false;
  const cancel = () => { try { decoder?.close(); } catch {} if (output) void output.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    progress({ phase: 'probe' });
    const data = await file.arrayBuffer();
    abort();
    const header = new Uint8Array(data, 0, Math.min(10, data.byteLength));
    if (header.length < 10 || !['GIF87a', 'GIF89a'].includes(String.fromCharCode(...header.subarray(0, 6)))) throw new VideoEngineError('input-invalid');
    const w = header[6] + 256 * header[7], h = header[8] + 256 * header[9];
    const width = Math.ceil(w / 2) * 2, height = Math.ceil(h / 2) * 2;
    if (!w || !h || width > 1920 || height > 1920 || width * height > 1920 * 1080) throw new VideoEngineError('limits');
    decoder = new Decoder({ data, type: 'image/gif' });
    await decoder.tracks.ready;
    await decoder.completed;
    abort();
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (!count) throw new VideoEngineError('input-invalid');
    if (count > 300) throw new VideoEngineError('limits');
    progress({ phase: 'capabilities' });
    const candidates: ('avc' | 'vp9' | 'vp8')[] = formatId === 'mp4' ? ['avc'] : ['vp9', 'vp8'];
    const codec = (await media.getEncodableVideoCodecs(candidates, { width, height, frameRate: 30 }))[0];
    if (!codec) throw new VideoEngineError('codec-unavailable');
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new VideoEngineError('conversion-failed');
    const format = formatId === 'mp4' ? new media.Mp4OutputFormat() : new media.WebMOutputFormat();
    const target = new media.BufferTarget();
    output = new media.Output({ format, target });
    const source = new media.CanvasSource(canvas, { codec, bitrate: media.QUALITY_MEDIUM });
    output.addVideoTrack(source);
    target.on('write', ({ end }) => { if (end > 64 * 1024 ** 2 && !overLimit) { overLimit = true; void output?.cancel().catch(() => undefined); } });
    abort();
    await output.start();
    let timestamp = 0;
    for (let i = 0; i < count; i++) {
      abort();
      const { image } = await decoder.decode({ frameIndex: i });
      try {
        const duration = Math.max(0.02, (image.duration ?? 100_000) / 1_000_000);
        if (!Number.isFinite(duration) || timestamp + duration > 30.001) throw new VideoEngineError('limits');
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, w, h);
        await source.add(timestamp, duration);
        timestamp += duration;
      } finally { image.close(); }
      if (overLimit) throw new VideoEngineError('output-limit');
      progress({ phase: 'convert', value: (i + 1) / count });
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    abort();
    progress({ phase: 'finalize', value: 1 });
    await output.finalize();
    abort();
    if (overLimit || (target.buffer?.byteLength ?? 0) > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
    if (!target.buffer?.byteLength) throw new VideoEngineError('conversion-failed');
    const name = (file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'animation') + format.fileExtension;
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
    try { decoder?.close(); } catch {}
    if (!success) await output?.cancel().catch(() => undefined);
  }
}

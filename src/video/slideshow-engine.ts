import type { SlideshowOptions, VideoConversionResult, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { checkSlideshowFiles, isValidSlideshowOptions, slideshowLimits } from './slideshow-options.ts';

async function isPhoto(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n)) ||
    (bytes.length === 12 && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP');
}

export async function createSlideshow(files: File[], formatId: VideoOutputFormatId, options: SlideshowOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  if (!isValidSlideshowOptions(options) || !checkSlideshowFiles(files) || files.length * options.secondsPerPhoto > slideshowLimits.maxSeconds) throw new VideoEngineError('limits');
  if (formatId !== 'mp4' && formatId !== 'webm') throw new VideoEngineError('input-invalid');
  abort();
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') throw new VideoEngineError('codec-unavailable');
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  abort();
  let output: InstanceType<typeof media.Output> | undefined;
  let success = false, overLimit = false;
  const cancel = () => { if (output) void output.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    progress({ phase: 'probe' });
    for (const file of files) { abort(); if (!await isPhoto(file)) throw new VideoEngineError('input-invalid'); }
    const { width, height, secondsPerPhoto, fit } = options;
    const fps = 10;
    progress({ phase: 'capabilities' });
    const candidates: ('avc' | 'vp9' | 'vp8')[] = formatId === 'mp4' ? ['avc'] : ['vp9', 'vp8'];
    const codec = (await media.getEncodableVideoCodecs(candidates, { width, height, frameRate: fps }))[0];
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
    target.on('write', ({ end }) => { if (end > slideshowLimits.maxOutputBytes && !overLimit) { overLimit = true; void output?.cancel().catch(() => undefined); } });
    await output.start();
    let written = 0;
    const totalFrames = files.length * secondsPerPhoto * fps;
    for (const file of files) {
      abort();
      const image = await createImageBitmap(file).catch(() => { throw new VideoEngineError('input-invalid'); });
      try {
        abort();
        if (!image.width || !image.height || image.width * image.height > slideshowLimits.maxPhotoPixels) throw new VideoEngineError('limits');
        const ratio = fit === 'cover' ? Math.max(width / image.width, height / image.height) : Math.min(width / image.width, height / image.height);
        const w = image.width * ratio, h = image.height * ratio;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
      } finally { image.close(); }
      for (let j = 0; j < secondsPerPhoto * fps; j++) {
        abort();
        await source.add(written / fps, 1 / fps);
        written++;
        if (overLimit) throw new VideoEngineError('output-limit');
        progress({ phase: 'convert', value: written / totalFrames });
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
    }
    abort();
    progress({ phase: 'finalize', value: 1 });
    await output.finalize();
    abort();
    if (overLimit || (target.buffer?.byteLength ?? 0) > slideshowLimits.maxOutputBytes) throw new VideoEngineError('output-limit');
    if (!target.buffer?.byteLength) throw new VideoEngineError('conversion-failed');
    const name = 'slideshow' + format.fileExtension;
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
    if (!success) await output?.cancel().catch(() => undefined);
  }
}

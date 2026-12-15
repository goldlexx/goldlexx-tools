import type {
  VideoConversionResult, VideoConversionOptions, VideoErrorCode, VideoInputProfile, VideoOutputFormatId,
  VideoProgress, VideoWorkerRequest, VideoWorkerResponse, FrameOptions, FrameResult, GifOptions, GifResult, SlideshowOptions, MergeOptions, SpeedOptions, SoundOptions, SplitOptions, SplitPart,
} from './contracts.ts';
import { videoLimits } from './limits.ts';
import { releaseVideoOutput } from './output-storage.ts';

export class VideoError extends Error {
  readonly code: VideoErrorCode;
  constructor(code: VideoErrorCode) { super(code); this.code = code; }
}

type WorkerFactory = () => Worker;

export class VideoDispatcher {
  private stopActive: ((code: VideoErrorCode) => void) | undefined;
  private disposed = false;
  private readonly createWorker: WorkerFactory;

  constructor(createWorker: WorkerFactory = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })) {
    this.createWorker = createWorker;
  }

  get busy() { return Boolean(this.stopActive); }

  private run<T>(
    request: (jobId: string) => VideoWorkerRequest,
    selectResult: (message: VideoWorkerResponse) => T | undefined,
    signal?: AbortSignal,
    onProgress?: (progress: VideoProgress) => void,
    timeoutMs: number = videoLimits.workerTimeoutMs,
  ): Promise<T> {
    if (this.disposed || signal?.aborted) return Promise.reject(new VideoError('cancelled'));
    if (this.stopActive) return Promise.reject(new VideoError('worker-error'));

    return new Promise<T>((resolve, reject) => {
      let worker: Worker;
      try { worker = this.createWorker(); }
      catch { reject(new VideoError('worker-error')); return; }

      let settled = false;
      let pendingCancelCode: VideoErrorCode | undefined;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      let timeout: ReturnType<typeof setTimeout> | undefined;

      const finish = (error?: VideoError, result?: T) => {
        if (settled) return;
        settled = true;
        if (timeout) clearTimeout(timeout);
        if (cancelTimer) clearTimeout(cancelTimer);
        signal?.removeEventListener('abort', abort);
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
        this.stopActive = undefined;
        if (error) reject(error);
        else resolve(result!);
      };

      const jobId = crypto.randomUUID();
      const cancel = (code: VideoErrorCode = 'cancelled') => {
        if (settled || cancelTimer) return;
        pendingCancelCode = code;
        try {
          worker.postMessage({ type: 'cancel', jobId } satisfies VideoWorkerRequest);
        } catch {
          finish(new VideoError(code));
          return;
        }
        cancelTimer = setTimeout(() => finish(new VideoError(code)), videoLimits.cancelGraceMs);
      };
      const abort = () => cancel('cancelled');

      this.stopActive = cancel;
      timeout = setTimeout(() => cancel('timeout'), timeoutMs);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { finish(new VideoError('cancelled')); return; }

      worker.onmessage = event => {
        const message = event.data as VideoWorkerResponse;
        if (!message || message.jobId !== jobId) return;
        if (message.type === 'progress') {
          try { onProgress?.(message.progress); } catch { /* UI callbacks must not break worker cleanup. */ }
        } else if (message.type === 'failed') {
          finish(new VideoError(pendingCancelCode ?? message.code));
        } else {
          if (pendingCancelCode) {
            if (message.type === 'converted') void releaseVideoOutput(message.result.temporaryEntry);
            if (message.type === 'split-created') for (const part of message.parts) void releaseVideoOutput(part.result.temporaryEntry);
            finish(new VideoError(pendingCancelCode));
            return;
          }
          const result = selectResult(message);
          if (result === undefined) finish(new VideoError('worker-error'));
          else finish(undefined, result);
        }
      };
      worker.onerror = () => finish(new VideoError(pendingCancelCode ?? 'worker-error'));
      worker.onmessageerror = () => finish(new VideoError(pendingCancelCode ?? 'worker-error'));

      try {
        worker.postMessage(request(jobId));
      } catch {
        finish(new VideoError('worker-error'));
      }
    });
  }

  probe(file: File, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoInputProfile> {
    return this.run(
      jobId => ({ type: 'probe', jobId, file }),
      message => message.type === 'complete' ? message.profile : undefined,
      signal,
      onProgress,
    );
  }

  convert(
    file: File,
    format: VideoOutputFormatId,
    signal?: AbortSignal,
    onProgress?: (progress: VideoProgress) => void,
    options?: VideoConversionOptions,
  ): Promise<VideoConversionResult> {
    return this.run(
      jobId => ({ type: 'convert', jobId, file, format, ...(options ? { options } : {}) }),
      message => message.type === 'converted' ? message.result : undefined,
      signal,
      onProgress,
      videoLimits.conversionTimeoutMs,
    );
  }

  extractFrame(file: File, options: FrameOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<FrameResult> {
    return this.run(
      jobId => ({ type: 'extract-frame', jobId, file, options }),
      message => message.type === 'frame-extracted' ? message.result : undefined,
      signal,
      onProgress,
    );
  }

  split(file: File, format: VideoOutputFormatId, options: SplitOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<SplitPart[]> {
    return this.run(jobId => ({ type: 'split-video', jobId, file, format, options }), message => message.type === 'split-created' ? message.parts : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  sound(file: File, audio: File, format: VideoOutputFormatId, options: SoundOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'sound-video', jobId, file, audio, format, options }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  speed(file: File, format: VideoOutputFormatId, options: SpeedOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'speed-video', jobId, file, format, options }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  merge(files: File[], format: VideoOutputFormatId, options: MergeOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'merge-video', jobId, files, format, options }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  slideshow(files: File[], format: VideoOutputFormatId, options: SlideshowOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'slideshow', jobId, files, format, options }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  loop(file: File, format: VideoOutputFormatId, repetitions: number, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'loop-video', jobId, file, format, repetitions }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  reverse(file: File, format: VideoOutputFormatId, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'reverse-video', jobId, file, format }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  gifToVideo(file: File, format: VideoOutputFormatId, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoConversionResult> {
    return this.run(jobId => ({ type: 'gif-to-video', jobId, file, format }), message => message.type === 'converted' ? message.result : undefined, signal, onProgress, videoLimits.conversionTimeoutMs);
  }

  createGif(file: File, options: GifOptions, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<GifResult> {
    return this.run(
      jobId => ({ type: 'video-to-gif', jobId, file, options }),
      message => message.type === 'gif-created' ? message.result : undefined,
      signal,
      onProgress,
      videoLimits.conversionTimeoutMs,
    );
  }

  dispose() {
    this.disposed = true;
    this.stopActive?.('cancelled');
  }
}

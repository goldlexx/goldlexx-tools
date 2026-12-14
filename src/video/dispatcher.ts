import type { VideoErrorCode, VideoInputProfile, VideoProgress, VideoWorkerRequest, VideoWorkerResponse } from './contracts.ts';
import { videoLimits } from './limits.ts';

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

  probe(file: File, signal?: AbortSignal, onProgress?: (progress: VideoProgress) => void): Promise<VideoInputProfile> {
    if (this.disposed || signal?.aborted) return Promise.reject(new VideoError('cancelled'));
    if (this.stopActive) return Promise.reject(new VideoError('worker-error'));

    return new Promise<VideoInputProfile>((resolve, reject) => {
      let worker: Worker;
      try { worker = this.createWorker(); }
      catch { reject(new VideoError('worker-error')); return; }

      let settled = false;
      let pendingCancelCode: VideoErrorCode | undefined;
      let cancelTimer: ReturnType<typeof setTimeout> | undefined;
      let timeout: ReturnType<typeof setTimeout> | undefined;

      const finish = (error?: VideoError, profile?: VideoInputProfile) => {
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
        else resolve(profile!);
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
      timeout = setTimeout(() => cancel('timeout'), videoLimits.workerTimeoutMs);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { finish(new VideoError('cancelled')); return; }

      worker.onmessage = event => {
        const message = event.data as VideoWorkerResponse;
        if (!message || message.jobId !== jobId) return;
        if (message.type === 'progress') {
          onProgress?.(message.progress);
        } else if (message.type === 'complete') {
          finish(undefined, message.profile);
        } else {
          finish(new VideoError(pendingCancelCode ?? message.code));
        }
      };
      worker.onerror = () => finish(new VideoError(pendingCancelCode ?? 'worker-error'));
      worker.onmessageerror = () => finish(new VideoError(pendingCancelCode ?? 'worker-error'));

      try {
        worker.postMessage({ type: 'probe', jobId, file } satisfies VideoWorkerRequest);
      } catch {
        finish(new VideoError('worker-error'));
      }
    });
  }

  dispose() {
    this.disposed = true;
    this.stopActive?.('cancelled');
  }
}

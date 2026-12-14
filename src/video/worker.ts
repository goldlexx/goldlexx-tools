import { probeVideo, VideoEngineError } from './engine.ts';
import type { VideoWorkerRequest, VideoWorkerResponse } from './contracts.ts';

type WorkerScope = {
  onmessage: ((event: MessageEvent<VideoWorkerRequest>) => void) | null;
  postMessage(message: VideoWorkerResponse): void;
};
const scope = self as unknown as WorkerScope;
let activeJobId: string | undefined;
let controller: AbortController | undefined;

scope.onmessage = event => {
  const request = event.data;
  if (request.type === 'cancel') {
    if (request.jobId === activeJobId) controller?.abort();
    return;
  }
  if (activeJobId) {
    scope.postMessage({ type: 'failed', jobId: request.jobId, code: 'worker-error' });
    return;
  }
  activeJobId = request.jobId;
  controller = new AbortController();
  const signal = controller.signal;
  void probeVideo(request.file, signal, progress => {
    if (!signal.aborted) scope.postMessage({ type: 'progress', jobId: request.jobId, progress });
  }).then(profile => {
    if (!signal.aborted) scope.postMessage({ type: 'complete', jobId: request.jobId, profile });
  }).catch(error => {
    const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'input-invalid';
    scope.postMessage({ type: 'failed', jobId: request.jobId, code });
  }).finally(() => {
    activeJobId = undefined;
    controller = undefined;
  });
};

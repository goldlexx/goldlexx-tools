import { AudioEngineError, convertToWav, mergeToWav, probeAudio, volumeToWav } from './engine.ts';
import type { AudioErrorCode, AudioProgress, AudioWorkerRequest, AudioWorkerResponse } from './contracts.ts';

type WorkerScope = {
  addEventListener(type: 'message', listener: (event: MessageEvent<AudioWorkerRequest>) => void): void;
  postMessage(message: AudioWorkerResponse): void;
};
const workerScope = self as unknown as WorkerScope;
let activeJobId: string | undefined;
let controller: AbortController | undefined;
function errorCode(error: unknown, signal: AbortSignal): AudioErrorCode {
  if (signal.aborted) return 'cancelled';
  if (error instanceof AudioEngineError) return error.code;
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('quota')) return 'quota';
  if (message.includes('limit')) return 'limits';
  return 'processing';
}
workerScope.addEventListener('message', event => {
  const request = event.data;
  if (request.type === 'cancel') {
    if (request.jobId === activeJobId) controller?.abort();
    return;
  }
  if (activeJobId) return;
  activeJobId = request.jobId;
  controller = new AbortController();
  const signal = controller.signal;
  const emit = (message: AudioWorkerResponse) => workerScope.postMessage(message);
  const progress = (value: AudioProgress) => {
    emit({ type: 'progress', jobId: request.jobId, progress: value });
  };
  void (async () => {
    try {
      if (request.type === 'probe') {
        const profile = await probeAudio(request.file, signal, progress, request.purpose ?? 'convert');
        if (!signal.aborted) emit({ type: 'probe-complete', jobId: request.jobId, profile, canConvertToWav: true });
      } else {
        const result = request.type === 'volume-wav'
          ? await volumeToWav(request.file, request.jobId, signal, progress, request)
          : request.type === 'merge-wav'
            ? await mergeToWav(request.files, request.jobId, signal, progress)
            : request.type === 'trim-wav'
            ? await convertToWav(request.file, request.jobId, signal, progress, { startSeconds: request.startSeconds, endSeconds: request.endSeconds })
            : await convertToWav(request.file, request.jobId, signal, progress);
        if (!signal.aborted) emit({
          type: 'complete', jobId: request.jobId, fileName: result.fileName, mime: 'audio/wav',
          bytes: result.bytes, durationSeconds: result.durationSeconds, sampleRate: result.sampleRate,
          channels: result.channels, output: result.output,
          ...('appliedGainDb' in result ? { appliedGainDb: result.appliedGainDb, sourcePeakDb: result.sourcePeakDb,
            outputPeakDb: result.outputPeakDb, clippingPrevented: result.clippingPrevented } : {}),
        });
      }
    } catch (error) {
      emit({ type: 'failed', jobId: request.jobId, code: errorCode(error, signal) });
    } finally {
      activeJobId = undefined;
      controller = undefined;
    }
  })();
});

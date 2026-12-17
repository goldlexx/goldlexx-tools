import { AudioEngineError } from './engine-error.ts';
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
  const emitComplete = (result: {
    fileName: string; bytes: number; durationSeconds: number; sampleRate: number; channels: number;
    output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string };
  }, extras?: { sourceLufs?: number; outputLufs?: number; appliedGainDb: number; sourcePeakDb: number; outputPeakDb: number; clippingPrevented: boolean }) => {
    if (signal.aborted) return;
    emit({
      type: 'complete', jobId: request.jobId, fileName: result.fileName, mime: (request.type === 'convert-mp3' || request.type === 'ringtone-mp3') ? 'audio/mpeg' : (request.type === 'convert-m4a' || request.type === 'ringtone-m4r') ? 'audio/mp4' : request.type === 'convert-flac' ? 'audio/flac' : request.type === 'convert-opus' ? 'audio/ogg' : 'audio/wav',
      bytes: result.bytes, durationSeconds: result.durationSeconds, sampleRate: result.sampleRate,
      channels: result.channels, output: result.output, ...extras,
    });
  };
  void (async () => {
    try {
      const { convertToWav, mergeToWav, probeAudio, speedToWav, volumeToWav } = await import('./engine.ts');
      if (signal.aborted) throw new AudioEngineError('cancelled');
      if (request.type === 'probe') {
        const profile = await probeAudio(request.file, signal, progress, request.purpose ?? 'convert');
        if (!signal.aborted) emit({ type: 'probe-complete', jobId: request.jobId, profile, canConvertToWav: true });
      } else if (request.type === 'reverse-wav') {
        emitComplete(await convertToWav(request.file,request.jobId,signal,progress,undefined,'wav',undefined,undefined,undefined,undefined,true));
      } else if ((request.type === 'ringtone-mp3' || request.type === 'ringtone-m4r')) {
        if(request.endSeconds-request.startSeconds>30.000001)throw new AudioEngineError('invalid-range');
        emitComplete(await convertToWav(request.file,request.jobId,signal,progress,{...request,ringtone:true},request.type==='ringtone-m4r'?'m4a':'mp3',128000));
      } else if (request.type === 'equalizer-wav') {
        emitComplete(await convertToWav(request.file,request.jobId,signal,progress,undefined,'wav',undefined,undefined,undefined,request));
      } else if (request.type === 'denoise-wav') {
        const result=await convertToWav(request.file,request.jobId,signal,progress,undefined,'wav',undefined,undefined,request);
        emitComplete(result);
      } else if (request.type === 'silence-wav') {
        const result=await convertToWav(request.file,request.jobId,signal,progress,undefined,'wav',undefined,request);
        emitComplete(result);
      } else if (request.type === 'pitch-wav') {
        emitComplete(await speedToWav(request.file, request.jobId, signal, progress, { speed: 1, semitones: request.semitones }));
      } else if (request.type === 'speed-wav') {
        const result = await speedToWav(request.file, request.jobId, signal, progress, request);
        emitComplete(result);
      } else if (request.type === 'volume-wav') {
        const result = await volumeToWav(request.file, request.jobId, signal, progress, request);
        emitComplete(result, {
          sourceLufs: result.sourceLufs, outputLufs: result.outputLufs, appliedGainDb: result.appliedGainDb, sourcePeakDb: result.sourcePeakDb,
          outputPeakDb: result.outputPeakDb, clippingPrevented: result.clippingPrevented,
        });
      } else {
        const result = request.type === 'merge-wav'
          ? await mergeToWav(request.files, request.jobId, signal, progress)
          : request.type === 'trim-wav'
            ? await convertToWav(request.file, request.jobId, signal, progress, { startSeconds: request.startSeconds, endSeconds: request.endSeconds, fadeInSeconds: request.fadeInSeconds, fadeOutSeconds: request.fadeOutSeconds })
            : await convertToWav(request.file, request.jobId, signal, progress, undefined, request.type === 'convert-m4a' ? 'm4a' : request.type === 'convert-flac' ? 'flac' : request.type === 'convert-mp3' ? 'mp3' : request.type === 'convert-opus' ? 'opus' : 'wav', request.type === 'convert-mp3' || request.type === 'convert-opus' ? request.bitrate : undefined);
        emitComplete(result);
      }
    } catch (error) {
      emit({ type: 'failed', jobId: request.jobId, code: errorCode(error, signal) });
    } finally {
      activeJobId = undefined;
      controller = undefined;
    }
  })();
});

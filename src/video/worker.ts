import { probeVideo, VideoEngineError } from './engine.ts';
import { loopVideo } from './loop-engine.ts';
import { splitVideo, releaseSplitParts } from './split-engine.ts';
import { addVideoSound } from './merge-engine.ts';
import { changeVideoSpeed } from './merge-engine.ts';
import { mergeVideos } from './merge-engine.ts';
import { createSlideshow } from './slideshow-engine.ts';
import { reverseVideo } from './reverse-engine.ts';
import { convertGifToVideo } from './gif-video-engine.ts';
import { createVideoGif } from './gif-engine.ts';
import { extractVideoFrame } from './frame-engine.ts';
import { convertVideo } from './conversion-engine.ts';
import { releaseVideoOutput } from './output-storage.ts';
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
  const jobId = request.jobId;
  const clear = () => {
    activeJobId = undefined;
    controller = undefined;
  };

  if (request.type === 'probe') {
    void probeVideo(request.file, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(profile => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'complete', jobId, profile });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'input-invalid';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'split-video') {
    void splitVideo(request.file, request.format, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(async parts => {
      if (signal.aborted) { await releaseSplitParts(parts); throw new VideoEngineError('cancelled'); }
      try { scope.postMessage({ type: 'split-created', jobId, parts }); }
      catch (error) { await releaseSplitParts(parts); throw error; }
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'sound-video') {
    void addVideoSound(request.file, request.audio, request.format, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'speed-video') {
    void changeVideoSpeed(request.file, request.format, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'merge-video') {
    void mergeVideos(request.files, request.format, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'slideshow') {
    void createSlideshow(request.files, request.format, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'loop-video') {
    void loopVideo(request.file, request.format, request.repetitions, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'reverse-video') {
    void reverseVideo(request.file, request.format, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'gif-to-video') {
    void convertGifToVideo(request.file, request.format, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'converted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'video-to-gif') {
    void createVideoGif(request.file, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'gif-created', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  if (request.type === 'extract-frame') {
    void extractVideoFrame(request.file, request.options, signal, progress => {
      if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
    }).then(result => {
      if (signal.aborted) throw new VideoEngineError('cancelled');
      scope.postMessage({ type: 'frame-extracted', jobId, result });
    }).catch(error => {
      const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
      scope.postMessage({ type: 'failed', jobId, code });
    }).finally(clear);
    return;
  }

  void convertVideo(request.file, request.format, signal, progress => {
    if (!signal.aborted) scope.postMessage({ type: 'progress', jobId, progress });
  }, request.options).then(async result => {
    if (signal.aborted) {
      await releaseVideoOutput(result.temporaryEntry);
      throw new VideoEngineError('cancelled');
    }
    try { scope.postMessage({ type: 'converted', jobId, result }); }
    catch (error) { await releaseVideoOutput(result.temporaryEntry); throw error; }
  }).catch(error => {
    const code = error instanceof VideoEngineError ? error.code : signal.aborted ? 'cancelled' : 'conversion-failed';
    scope.postMessage({ type: 'failed', jobId, code });
  }).finally(clear);
};

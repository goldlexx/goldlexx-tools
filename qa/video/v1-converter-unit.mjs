import assert from 'node:assert/strict';
import { isValidVideoTransform, videoTransformOptions } from '../../src/video/transform-options.ts';
import { isValidVideoResize } from '../../src/video/resize-options.ts';
import { planVideoSplit } from '../../src/video/split-options.ts';
import { VideoDispatcher, VideoError } from '../../src/video/dispatcher.ts';

import { videoOutputTimestamp } from '../../src/video/output-storage.ts';

let checks = 0;
async function test(name, fn) {
  await fn();
  checks++;
  console.log('PASS', name);
}

await test('OPFS cleanup only recognizes VIDEO output names', () => {
  const now = Date.now();
  const base = 'goldlexx-video-tmp-' + now + '-';
  const id = crypto.randomUUID();
  assert.equal(videoOutputTimestamp(base + id + '.tmp'), now);
  for (const other of [base + 'notes.txt', base + 'notes.tmp', base + id + '.txt', 'other-' + base + id + '.tmp']) {
    assert.equal(videoOutputTimestamp(other), undefined);
  }
});

const inputFile = new File(['small-webm-fixture'], 'source.webm', { type: 'video/webm' });
const outputFile = new File(['converted-output'], 'source.mp4', { type: 'video/mp4' });
const result = {
  file: outputFile,
  fileName: 'source.mp4',
  format: 'mp4',
  mimeType: 'video/mp4',
  videoCodec: 'avc',
  audioCodec: null,
  size: outputFile.size,
};

class FakeWorker {
  onmessage = null;
  onerror = null;
  onmessageerror = null;
  messages = [];
  terminated = false;

  constructor(respondToCancel = true) { this.respondToCancel = respondToCancel; }

  postMessage(message) {
    this.messages.push(message);
    if (message.type === 'convert') this.jobId = message.jobId;
    if (message.type === 'cancel' && this.respondToCancel) {
      queueMicrotask(() => this.onmessage?.({
        data: { type: 'failed', jobId: this.jobId, code: 'cancelled' },
      }));
    }
  }

  emit(message) { this.onmessage?.({ data: message }); }
  terminate() { this.terminated = true; }
}

await test('conversion returns the completed local file and reports progress', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const progress = [];
  const pending = dispatcher.convert(inputFile, 'mp4', undefined, value => progress.push(value));
  const jobId = worker.messages[0].jobId;
  assert.equal(worker.messages[0].type, 'convert');
  assert.equal(worker.messages[0].format, 'mp4');
  assert.equal(dispatcher.busy, true);
  worker.emit({ type: 'progress', jobId, progress: { phase: 'convert', value: 0.5 } });
  worker.emit({ type: 'converted', jobId, result });
  assert.equal(await pending, result);
  assert.deepEqual(progress, [{ phase: 'convert', value: 0.5 }]);
  assert.equal(dispatcher.busy, false);
  assert.equal(worker.terminated, true);
});

await test('dispatcher rejects a second conversion while one is active', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm');
  await assert.rejects(dispatcher.convert(inputFile, 'mp4'), error => error instanceof VideoError && error.code === 'worker-error');
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
  assert.equal(dispatcher.busy, false);
});

await test('already-aborted signals do not create a worker', async () => {
  const controller = new AbortController();
  controller.abort();
  let created = 0;
  const dispatcher = new VideoDispatcher(() => { created++; return new FakeWorker(); });
  await assert.rejects(dispatcher.convert(inputFile, 'mp4', controller.signal), error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(created, 0);
});

await test('active conversion cancels and terminates its worker', async () => {
  const controller = new AbortController();
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm', controller.signal);
  controller.abort();
  await assert.rejects(pending, error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(worker.terminated, true);
  assert.equal(dispatcher.busy, false);
});

await test('dispose cancels active conversion and prevents reuse', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'mp4');
  dispatcher.dispose();
  await assert.rejects(pending, error => error instanceof VideoError && error.code === 'cancelled');
  await assert.rejects(dispatcher.convert(inputFile, 'mp4'), error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(worker.terminated, true);
});

await test('worker creation failures are surfaced', async () => {
  const dispatcher = new VideoDispatcher(() => { throw new Error('worker unavailable'); });
  await assert.rejects(dispatcher.convert(inputFile, 'mp4'), error => error instanceof VideoError && error.code === 'worker-error');
});

await test('unresponsive conversion worker is terminated after timeout', async () => {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  let timerId = 0;
  globalThis.setTimeout = ((callback) => {
    const id = ++timerId;
    queueMicrotask(() => callback());
    return id;
  });
  globalThis.clearTimeout = (() => undefined);
  try {
    const worker = new FakeWorker(false);
    const dispatcher = new VideoDispatcher(() => worker);
    const pending = dispatcher.convert(inputFile, 'mp4');
    await assert.rejects(pending, error => error instanceof VideoError && error.code === 'timeout');
    assert.equal(worker.terminated, true);
    assert.equal(dispatcher.busy, false);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
});

await test('worker errors do not leave a conversion marked busy', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm');
  worker.onerror?.({});
  await assert.rejects(pending, error => error instanceof VideoError && error.code === 'worker-error');
  assert.equal(dispatcher.busy, false);
  assert.equal(worker.terminated, true);
});

await test('compression preset is forwarded to the worker without changing ordinary conversions', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { compression: 'low' });
  assert.deepEqual(worker.messages[0].options, { compression: 'low' });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
});

await test('trim range is forwarded through the existing conversion worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { trim: { start: 0.3, end: 1.1 } });
  assert.deepEqual(worker.messages[0].options, { trim: { start: 0.3, end: 1.1 } });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
});

await test('crop rectangle is forwarded through the existing conversion worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const crop = { left: 20, top: 10, width: 160, height: 100 };
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { crop });
  assert.deepEqual(worker.messages[0].options, { crop });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
});

await test('resize validates even dimensions, area and fitting mode', () => {
  for (const [width, height] of [[2, 2], [1920, 1080], [2160, 4096], [4096, 2160]]) assert.ok(isValidVideoResize({ width, height, fit: 'contain' }));
  for (const [width, height] of [[0, 2], [3, 10], [4098, 2], [4096, 4096], [NaN, 720], [2, Infinity]]) assert.equal(isValidVideoResize({ width, height, fit: 'contain' }), false);
  assert.equal(isValidVideoResize({ width: 100, height: 100, fit: 'invalid' }), false);
});
await test('resize options reach the shared conversion worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const resize = { width: 160, height: 90, fit: 'contain' };
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { resize });
  assert.deepEqual(worker.messages[0].options, { resize });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
});

await test('rotation and mirror combinations map to clockwise rotation and horizontal flip', () => {
  for (const rotation of [0, 90, 180, 270]) {
    for (const mirror of ['none', 'horizontal', 'vertical', 'both']) {
      assert.ok(isValidVideoTransform({ rotation, mirror }));
      const expected = (rotation + (mirror === 'vertical' || mirror === 'both' ? 180 : 0)) % 360;
      assert.deepEqual(videoTransformOptions({ rotation, mirror }), { rotate: expected, flip: mirror === 'horizontal' || mirror === 'vertical' });
    }
  }
  assert.equal(isValidVideoTransform({ rotation: 45, mirror: 'none' }), false);
  assert.equal(isValidVideoTransform({ rotation: 90, mirror: 'invalid' }), false);
});
await test('rotation and mirror are forwarded to the worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const transform = { rotation: 90, mirror: 'vertical' };
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { transform });
  assert.deepEqual(worker.messages[0].options, { transform });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  await pending;
});

await test('audio removal is forwarded through the worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.convert(inputFile, 'webm', undefined, undefined, { removeAudio: true });
  assert.deepEqual(worker.messages[0].options, { removeAudio: true });
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result: { ...result, audioCodec: null } });
  assert.equal((await pending).audioCodec, null);
});

await test('frame extraction forwards the requested timestamp and image format', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const options = { time: 0.6, format: 'png' };
  const pending = dispatcher.extractFrame(inputFile, options);
  assert.equal(worker.messages[0].type, 'extract-frame');
  assert.deepEqual(worker.messages[0].options, options);
  const frame = { file: new File(['image'], 'frame.png', { type: 'image/png' }), width: 320, height: 180, timestamp: 0.6 };
  worker.emit({ type: 'frame-extracted', jobId: worker.messages[0].jobId, result: frame });
  assert.equal(await pending, frame);
  assert.equal(worker.terminated, true);
});

await test('GIF worker receives clip options and returns the encoded animation', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const options = { time: 0.1, duration: 1, fps: 10, maxSide: 320 };
  const pending = dispatcher.createGif(inputFile, options);
  assert.equal(worker.messages[0].type, 'video-to-gif');
  assert.deepEqual(worker.messages[0].options, options);
  const gif = { file: new File(['GIF89a'], 'clip.gif', { type: 'image/gif' }), width: 320, height: 180, duration: 1, frameCount: 10 };
  worker.emit({ type: 'gif-created', jobId: worker.messages[0].jobId, result: gif });
  assert.equal(await pending, gif);
});

await test('GIF to video uses the selected container and the existing result lifecycle', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.gifToVideo(inputFile, 'webm');
  assert.equal(worker.messages[0].type, 'gif-to-video');
  assert.equal(worker.messages[0].format, 'webm');
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result: { ...result, audioCodec: null } });
  assert.equal((await pending).audioCodec, null);
});
await test('reverse video uses the selected format and the shared worker result lifecycle', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.reverse(inputFile, 'webm');
  assert.equal(worker.messages[0].type, 'reverse-video');
  assert.equal(worker.messages[0].format, 'webm');
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result: { ...result, audioCodec: null } });
  assert.equal((await pending).audioCodec, null);
});
await test('slideshow preserves photo order and output settings in worker request', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const files = [new File(['first'], 'first.png'), new File(['second'], 'second.png')];
  const options = { secondsPerPhoto: 2, width: 1280, height: 720, fit: 'contain' };
  const pending = dispatcher.slideshow(files, 'webm', options);
  assert.equal(worker.messages[0].type, 'slideshow');
  assert.deepEqual(worker.messages[0].files, files);
  assert.deepEqual(worker.messages[0].options, options);
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result: { ...result, audioCodec: null } });
  assert.equal((await pending).audioCodec, null);
});
await test('loop worker receives repetition count and container', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.loop(inputFile, 'webm', 3);
  assert.equal(worker.messages[0].type, 'loop-video');
  assert.equal(worker.messages[0].repetitions, 3);
  assert.equal(worker.messages[0].format, 'webm');
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  assert.equal(await pending, result);
});
await test('merge forwards ordered clips and common dimensions', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const files = [new File(['a'], 'a.webm'), new File(['b'], 'b.mp4')];
  const options = { width: 1280, height: 720, fit: 'contain' };
  const pending = dispatcher.merge(files, 'webm', options);
  assert.equal(worker.messages[0].type, 'merge-video');
  assert.deepEqual(worker.messages[0].files, files);
  assert.deepEqual(worker.messages[0].options, options);
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  assert.equal(await pending, result);
});
await test('speed sends rate and audio choice to the worker', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const options = { factor: 0.5, mute: true };
  const pending = dispatcher.speed(inputFile, 'webm', options);
  assert.equal(worker.messages[0].type, 'speed-video');
  assert.deepEqual(worker.messages[0].options, options);
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result: { ...result, audioCodec: null } });
  assert.equal((await pending).audioCodec, null);
});
await test('sound edit sends both files and mix controls', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const audio = new File(['sound'], 'music.wav');
  const options = { mode: 'mix', volume: 0.6, originalVolume: 0.4 };
  const pending = dispatcher.sound(inputFile, audio, 'webm', options);
  assert.equal(worker.messages[0].type, 'sound-video');
  assert.equal(worker.messages[0].audio, audio);
  assert.deepEqual(worker.messages[0].options, options);
  worker.emit({ type: 'converted', jobId: worker.messages[0].jobId, result });
  assert.equal(await pending, result);
});
await test('split planning covers the entire source with validated boundaries', () => {
  assert.deepEqual(planVideoSplit(6, { mode: 'count', count: 3 }), [{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 4, end: 6 }]);
  assert.deepEqual(planVideoSplit(5, { mode: 'interval', seconds: 2 }), [{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 4, end: 5 }]);
  assert.deepEqual(planVideoSplit(5, { mode: 'marks', marks: [1, 3] }), [{ start: 0, end: 1 }, { start: 1, end: 3 }, { start: 3, end: 5 }]);
  for (const options of [{ mode: 'count', count: 11 }, { mode: 'interval', seconds: 0.26 }, { mode: 'marks', marks: [3, 1] }, { mode: 'marks', marks: [0] }, { mode: 'marks', marks: [5] }, { mode: 'marks', marks: [4.9] }]) assert.throws(() => planVideoSplit(5, options));
});
await test('split dispatcher forwards the job and returns all parts', async () => {
  const worker = new FakeWorker(), dispatcher = new VideoDispatcher(() => worker);
  const options = { mode: 'count', count: 2 };
  const pending = dispatcher.split(inputFile, 'webm', options);
  assert.equal(worker.messages[0].type, 'split-video');
  assert.deepEqual(worker.messages[0].options, options);
  const parts = [{ start: 0, end: 1, result }, { start: 1, end: 2, result }];
  worker.emit({ type: 'split-created', jobId: worker.messages[0].jobId, parts });
  assert.equal(await pending, parts);
});
console.log('VIDEO V1 converter unit checks passed:', checks);

import assert from 'node:assert/strict';
import { VideoDispatcher, VideoError } from '../../src/video/dispatcher.ts';
import { checkVideoInput, videoLimits } from '../../src/video/limits.ts';

let checks = 0;
async function test(name, fn) {
  await fn();
  checks++;
  console.log('PASS', name);
}

const file = { name: 'fixture.webm', size: 1024 };
const profile = {
  fileName: 'fixture.webm',
  fileBytes: 1024,
  container: 'WebM',
  mimeType: 'video/webm',
  durationSeconds: 1,
  durationSource: 'metadata',
  width: 320,
  height: 180,
  rotation: 0,
  frameRate: 30,
  videoCodec: 'vp8',
  videoCodecString: null,
  videoCanDecode: true,
  averageBitrate: null,
  trackCount: 1,
  tracksTruncated: false,
  tracks: [],
  outputVideoCodecs: ['vp8'],
  outputAudioCodecs: ['opus'],
};

class FakeWorker {
  onmessage = null;
  onerror = null;
  onmessageerror = null;
  messages = [];
  terminated = false;

  constructor(respondToCancel = true) {
    this.respondToCancel = respondToCancel;
  }

  postMessage(message) {
    this.messages.push(message);
    if (message.type === 'probe') this.jobId = message.jobId;
    if (message.type === 'cancel' && this.respondToCancel) {
      queueMicrotask(() => this.onmessage?.({
        data: { type: 'failed', jobId: this.jobId, code: 'cancelled' },
      }));
    }
  }

  emit(message) {
    this.onmessage?.({ data: message });
  }

  terminate() {
    this.terminated = true;
  }
}

await test('input size and invalid sizes are bounded', () => {
  assert.equal(checkVideoInput({ size: 0 }), 'input-invalid');
  assert.equal(checkVideoInput({ size: -1 }), 'input-invalid');
  assert.equal(checkVideoInput({ size: Number.NaN }), 'input-invalid');
  assert.equal(checkVideoInput({ size: 1 }), null);
  assert.equal(checkVideoInput({ size: videoLimits.maxInputBytes }), null);
  assert.equal(checkVideoInput({ size: videoLimits.maxInputBytes + 1 }), 'limits');
});

await test('worker reports progress and resolves a valid profile', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const progress = [];
  const pending = dispatcher.probe(file, undefined, value => progress.push(value));
  const jobId = worker.messages[0].jobId;
  assert.equal(dispatcher.busy, true);
  worker.emit({ type: 'progress', jobId, progress: { phase: 'probe' } });
  worker.emit({ type: 'complete', jobId, profile });
  assert.equal(await pending, profile);
  assert.deepEqual(progress, [{ phase: 'probe' }]);
  assert.equal(dispatcher.busy, false);
  assert.equal(worker.terminated, true);
});

await test('dispatcher rejects a second concurrent task', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.probe(file);
  await assert.rejects(dispatcher.probe(file), error => error instanceof VideoError && error.code === 'worker-error');
  worker.emit({ type: 'complete', jobId: worker.messages[0].jobId, profile });
  await pending;
  assert.equal(dispatcher.busy, false);
});

await test('already-aborted signals do not create a worker', async () => {
  const controller = new AbortController();
  controller.abort();
  let created = 0;
  const dispatcher = new VideoDispatcher(() => { created++; return new FakeWorker(); });
  await assert.rejects(dispatcher.probe(file, controller.signal), error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(created, 0);
});

await test('active tasks cancel and terminate their worker', async () => {
  const controller = new AbortController();
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.probe(file, controller.signal);
  controller.abort();
  await assert.rejects(pending, error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(worker.terminated, true);
  assert.equal(dispatcher.busy, false);
});

await test('dispose cancels active work and prevents reuse', async () => {
  const worker = new FakeWorker();
  const dispatcher = new VideoDispatcher(() => worker);
  const pending = dispatcher.probe(file);
  dispatcher.dispose();
  await assert.rejects(pending, error => error instanceof VideoError && error.code === 'cancelled');
  await assert.rejects(dispatcher.probe(file), error => error instanceof VideoError && error.code === 'cancelled');
  assert.equal(worker.terminated, true);
});

await test('worker creation failures are surfaced', async () => {
  const dispatcher = new VideoDispatcher(() => { throw new Error('worker unavailable'); });
  await assert.rejects(dispatcher.probe(file), error => error instanceof VideoError && error.code === 'worker-error');
});

await test('timeout terminates an unresponsive worker', async () => {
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
    const pending = dispatcher.probe(file);
    await assert.rejects(pending, error => error instanceof VideoError && error.code === 'timeout');
    assert.equal(worker.terminated, true);
    assert.equal(dispatcher.busy, false);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
});

console.log('VIDEO V0 unit checks passed:', checks);

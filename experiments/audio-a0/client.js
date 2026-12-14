let worker;
let active;
let nextId = 0;
const pending = new Map();
const buffered = new Map();

function stop(reason) {
  worker?.terminate();
  worker = undefined;
  active = undefined;
  for (const { reject } of pending.values()) reject(new Error(reason));
  pending.clear();
}

function request(op, params) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onerror = (event) => stop(event.message || 'worker error');
    worker.onmessage = ({ data }) => {
      const job = pending.get(data.id);
      if (!job) return;
      if (data.progress !== undefined) {
        if (job.cancelAt !== undefined && data.progress >= job.cancelAt) stop('cancelled');
        return;
      }
      pending.delete(data.id);
      active = undefined;
      if (data.error) job.reject(new Error(data.error));
      else {
        if (data.blob) buffered.set(job.key, data.blob);
        job.resolve(data.result);
      }
    };
  }
  if (active) throw new Error('one active job per worker');
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, cancelAt: params?.cancelAt, key: params?.key });
    active = id;
    worker.postMessage({ id, op, ...params });
  });
}

window.probe = {
  async convert(files, options) {
    const start = performance.now();
    const result = await request('convert', { files, ...options });
    return { ...result, wallMs: performance.now() - start };
  },
  stop,
  async file(key) {
    if (buffered.has(key)) return buffered.get(key);
    const root = await navigator.storage.getDirectory();
    return (await root.getFileHandle(key)).getFile();
  },
  async remove(key) {
    if (buffered.delete(key)) return;
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(key);
  },
  async prepare(paths) {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
    const cache = await caches.open('audio-a0');
    await cache.addAll(paths);
  },
};

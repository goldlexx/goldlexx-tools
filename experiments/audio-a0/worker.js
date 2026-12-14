const outputName = /\.(wav|mp3|flac|opus|vorbis|m4a)$/;
const memoryLimit = 16 * 1024 ** 2;

function bufferOutput() {
  const blockSize = 256 * 1024;
  const blocks = [];
  let length = 0;
  return {
    write(data, position) {
      if (position + data.length > memoryLimit) throw new Error('OPFS unavailable: 16 MiB output limit reached');
      length = Math.max(length, position + data.length);
      while (data.length) {
        const index = Math.floor(position / blockSize);
        const offset = position % blockSize;
        const count = Math.min(data.length, blockSize - offset);
        blocks[index] ??= new Uint8Array(blockSize);
        blocks[index].set(data.subarray(0, count), offset);
        position += count;
        data = data.subarray(count);
      }
    },
    finish() {
      const parts = [];
      for (let offset = 0; offset < length; offset += blockSize) {
        const bytes = blocks[offset / blockSize] ?? new Uint8Array(blockSize);
        parts.push(bytes.subarray(0, Math.min(blockSize, length - offset)));
      }
      return { bytes: length, blob: new Blob(parts) };
    },
  };
}

async function fileOutput(root, key) {
  const output = await root.getFileHandle(key, { create: true });
  const handle = await output.createSyncAccessHandle();
  try {
    handle.truncate(0);
    return {
      write(data, position) {
        if (handle.write(data, { at: position }) !== data.byteLength) throw new Error('short OPFS write');
      },
      finish() {
        handle.flush();
        const bytes = handle.getSize();
        handle.close();
        return { bytes };
      },
      close: () => handle.close(),
    };
  } catch (error) {
    handle.close();
    throw error;
  }
}

self.onmessage = async ({ data: { id, op, files, key, ...options } }) => {
  if (op !== 'convert') return;
  const start = performance.now();
  let root, target;
  let storage = 'opfs';
  let stage = 'load';
  let storageFallback;
  try {
    if (!outputName.test(key)) throw new Error('invalid output name');
    const engine = options.engine === 'audiojs' ? await import('./wav.js') : await import('./media.js');
    const loaded = performance.now();
    try {
      stage = 'opfs.getDirectory';
      root = await navigator.storage.getDirectory();
      stage = 'opfs.fileHandle';
      target = await fileOutput(root, key);
    } catch (error) {
      if (root) await root.removeEntry(key).catch(() => {});
      storageFallback = stage + ': ' + String(error);
      storage = 'buffer';
      target = bufferOutput();
    }
    stage = 'process';
    let writes = 0;
    let maxWrite = 0;
    const stats = await engine.convert(files, options, (data, position) => {
      target.write(data, position);
      writes++;
      maxWrite = Math.max(maxWrite, data.byteLength);
    }, progress => {
      if (options.cancelAt !== undefined) self.postMessage({ id, progress });
    });
    stage = 'finish';
    const { bytes, blob } = target.finish();
    target = undefined;
    self.postMessage({ id, blob, result: {
      ...stats, bytes, writes, maxWrite, storage, storageFallback, importMs: loaded - start,
      workerMs: performance.now() - start, isolated: self.crossOriginIsolated,
      sab: typeof SharedArrayBuffer !== 'undefined',
      dedicated: self instanceof DedicatedWorkerGlobalScope,
    } });
  } catch (error) {
    target?.close?.();
    if (root) await root.removeEntry(key).catch(() => {});
    self.postMessage({ id, error: stage + ': ' + String(error), storage, storageFallback });
  }
};

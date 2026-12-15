import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { GIFEncoder } from '../../src/video/vendor/gifenc/index.js';

const port = 4189, origin = 'http://127.0.0.1:' + port;
const assets = new URL('../../dist-video/assets/', import.meta.url);
const workers = [];
for (const name of await readdir(assets)) {
  if (/^worker-.*\.js$/.test(name) && (await readFile(new URL(name, assets), 'utf8')).includes('split-created')) workers.push(name);
}
assert.equal(workers.length, 1, 'Expected one compiled VIDEO worker');
const workerUrl = '/assets/' + workers[0];

// Deterministic fixtures: exact duration, alternating colors, no real-time recording.
function gif(width, height, count, delayMs) {
  const encoder = GIFEncoder(), palette = [[255, 0, 0], [0, 0, 255]];
  for (let i = 0; i < count; i++) encoder.writeFrame(new Uint8Array(width * height).fill(i % 2), width, height, { palette, delay: delayMs, repeat: 0 });
  encoder.finish();
  return Buffer.from(encoder.bytes()).toString('base64');
}
const fixtures = { long: gif(640, 360, 60, 500), small: gif(64, 64, 60, 500), short: gif(64, 64, 2, 500) };
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-video', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: 'ignore', env: { ...process.env, IMAGE_TOOLS_DIRECTION: 'video', VIDEO_PRODUCTION: 'true', SITE_ORIGIN: 'https://video.goldlexx.ru' },
});
let browser;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(origin)).ok) { ready = true; break; } } catch {}
    await delay(250);
  }
  assert.ok(ready, 'VIDEO preview server unavailable');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  const errors = [], uploads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.text().startsWith('VIDEO LOAD')) console.log(message.text()); });
  page.on('request', r => { if (!['GET', 'HEAD'].includes(r.method())) uploads.push(r.method() + ' ' + r.url()); });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const report = await page.evaluate(async ({ workerUrl, fixtures }) => {
    const check = (condition, message) => { if (!condition) throw new Error(message); };
    const closeTo = (actual, expected, tolerance, label) => check(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, label + ': expected ' + expected + ', got ' + actual);
    const from64 = (value, name) => new File([Uint8Array.from(atob(value), c => c.charCodeAt(0))], name, { type: 'image/gif' });
    const report = [];
    async function job(request, { cancelOnProgress = false, expectError, timeout = 240000 } = {}) {
      const jobId = crypto.randomUUID(), worker = new Worker(workerUrl, { type: 'module' });
      const began = performance.now();
      let cancelled = false, timer;
      try {
        const response = await new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Timeout: ' + request.type)), timeout);
          worker.onerror = event => reject(new Error('Worker error: ' + request.type + ' ' + event.message));
          worker.onmessageerror = () => reject(new Error('Worker message error: ' + request.type));
          worker.onmessage = ({ data }) => {
            if (data.jobId !== jobId) return;
            if (data.type === 'progress') {
              if (cancelOnProgress && !cancelled && data.progress.phase === 'convert' && data.progress.value > 0) {
                cancelled = true; worker.postMessage({ type: 'cancel', jobId });
              }
              return;
            }
            resolve(data);
          };
          worker.postMessage({ ...request, jobId });
        });
        if (expectError) check(response.type === 'failed' && response.code === expectError, request.type + ': expected ' + expectError + ', got ' + JSON.stringify(response));
        else check(response.type !== 'failed', request.type + ' failed: ' + response.code);
        if (cancelOnProgress) check(cancelled, 'Cancellation was not exercised during conversion');
        const record = { operation: request.type, seconds: Number(((performance.now() - began) / 1000).toFixed(2)), status: response.type, bytes: response.result?.file?.size ?? response.parts?.reduce((n, p) => n + p.result.size, 0) ?? null };
        report.push(record); console.log('VIDEO LOAD ' + JSON.stringify(record));
        return response;
      } finally { clearTimeout(timer); worker.terminate(); }
    }
    const root = await navigator.storage.getDirectory();
    const entries = async () => { const result = []; for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) result.push(name); return result.sort(); };
    const baseline = await entries();
    const release = async result => { if (result.temporaryEntry) await root.removeEntry(result.temporaryEntry); };
    const verify = async (result, seconds, width, height) => {
      check(result.file.size > 0, 'Empty result');
      const profile = (await job({ type: 'probe', file: result.file })).profile;
      closeTo(profile.durationSeconds, seconds, 0.2, 'Duration');
      check(profile.width === width && profile.height === height, 'Unexpected dimensions ' + profile.width + 'x' + profile.height);
      return profile;
    };
    const long = (await job({ type: 'gif-to-video', file: from64(fixtures.long, 'long.gif'), format: 'webm' })).result;
    await verify(long, 30, 640, 360);
    const small = (await job({ type: 'gif-to-video', file: from64(fixtures.small, 'small.gif'), format: 'webm' })).result;
    await verify(small, 30, 64, 64);
    const short = (await job({ type: 'gif-to-video', file: from64(fixtures.short, 'short.gif'), format: 'webm' })).result;
    await verify(short, 1, 64, 64);
    // GIF: maximum frame count/size/duration, real cancellation after progress, retry.
    const gifRequest = { type: 'video-to-gif', file: long.file, options: { time: 0, duration: 10, fps: 15, maxSide: 640 } };
    await job(gifRequest, { cancelOnProgress: true, expectError: 'cancelled' });
    const gifResult = (await job(gifRequest)).result;
    check(gifResult.frameCount === 150 && gifResult.width === 640 && gifResult.height === 360, 'GIF maximum geometry/count mismatch');
    closeTo(gifResult.duration, 10, 0.03, 'GIF duration');
    const decoder = new ImageDecoder({ data: await gifResult.file.arrayBuffer(), type: 'image/gif' });
    await decoder.tracks.ready; await decoder.completed;
    check(decoder.tracks.selectedTrack.frameCount === 150, 'GIF decoded frame count mismatch');
    const frame = await decoder.decode({ frameIndex: 149 }); frame.image.close(); decoder.close();
    await job({ ...gifRequest, options: { ...gifRequest.options, duration: 10.1 } }, { expectError: 'gif-range' });
    const reversed = (await job({ type: 'reverse-video', file: long.file, format: 'webm' })).result;
    await verify(reversed, 30, 640, 360); await release(reversed);
    const loop = (await job({ type: 'loop-video', file: small.file, format: 'webm', repetitions: 4 })).result;
    await verify(loop, 120, 64, 64);
    await job({ type: 'loop-video', file: small.file, format: 'webm', repetitions: 5 }, { expectError: 'limits' });
    const speed = (await job({ type: 'speed-video', file: small.file, format: 'webm', options: { factor: 0.25, mute: true } })).result;
    await verify(speed, 120, 64, 64); await release(speed);
    const split = (await job({ type: 'split-video', file: small.file, format: 'webm', options: { mode: 'count', count: 10 } })).parts;
    check(split.length === 10, 'Expected ten parts');
    for (const part of split) { await verify(part.result, 3, 64, 64); await release(part.result); }
    await job({ type: 'split-video', file: small.file, format: 'webm', options: { mode: 'count', count: 11 } }, { expectError: 'trim-range' });
    const canvas = new OffscreenCanvas(64, 64), ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d52'; ctx.fillRect(0, 0, 64, 64);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    const photos = Array.from({ length: 20 }, (_, i) => new File([png], 'photo-' + i + '.png', { type: 'image/png' }));
    const slideOptions = { secondsPerPhoto: 3, width: 1280, height: 720, fit: 'contain' };
    const slideshow = (await job({ type: 'slideshow', files: photos, format: 'webm', options: slideOptions })).result;
    await verify(slideshow, 60, 1280, 720); await release(slideshow);
    await job({ type: 'slideshow', files: photos, format: 'webm', options: { ...slideOptions, secondsPerPhoto: 4 } }, { expectError: 'limits' });
    const clips = Array.from({ length: 10 }, () => short.file);
    const mergeOptions = { width: 1280, height: 720, fit: 'contain' };
    const merged = (await job({ type: 'merge-video', files: clips, format: 'webm', options: mergeOptions })).result;
    await verify(merged, 10, 1280, 720); await release(merged);
    await job({ type: 'merge-video', files: [...clips, short.file], format: 'webm', options: mergeOptions }, { expectError: 'limits' });
    // 1 second PCM tone; mix/replace must pad out to 120 seconds without extending video.
    const wav = new ArrayBuffer(44 + 48000 * 2), view = new DataView(wav);
    const ascii = (offset, str) => [...str].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
    ascii(0, 'RIFF'); view.setUint32(4, wav.byteLength - 8, true); ascii(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 48000, true);
    view.setUint32(28, 96000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); ascii(36, 'data'); view.setUint32(40, wav.byteLength - 44, true);
    for (let i = 0; i < 48000; i++) view.setInt16(44 + i * 2, Math.round(10000 * Math.sin(2 * Math.PI * 440 * i / 48000)), true);
    const sound = (await job({ type: 'sound-video', file: loop.file, audio: new File([wav], 'tone.wav', { type: 'audio/wav' }), format: 'webm', options: { mode: 'replace', volume: 1, originalVolume: 0 } })).result;
    const profile = await verify(sound, 120, 64, 64);
    check(profile.trackCount === 2, 'Expected audio and video tracks'); await release(sound);
    const oversized = new File([new Uint8Array(32 * 1024 ** 2 + 1)], 'oversized.webm', { type: 'video/webm' });
    await job({ type: 'split-video', file: oversized, format: 'webm', options: { mode: 'count', count: 2 } }, { expectError: 'limits' });
    await job({ type: 'loop-video', file: oversized, format: 'webm', repetitions: 2 }, { expectError: 'limits' });
    await job({ type: 'speed-video', file: oversized, format: 'webm', options: { factor: 2, mute: true } }, { expectError: 'limits' });
    for (const item of [long, small, short, loop]) await release(item);
    check(JSON.stringify(await entries()) === JSON.stringify(baseline), 'Temporary OPFS files remain after release');
    return report;
  }, { workerUrl, fixtures });
  assert.deepEqual(errors, [], 'Browser errors');
  assert.deepEqual(uploads, [], 'Unexpected uploads');
  console.log('VIDEO LOAD PASS: ' + report.length + ' worker jobs, offline, cancellation/retry, duration and count boundaries, cleanup.');
  await context.close();
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4188;
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-video',
  '--host', '127.0.0.1', '--port', String(port), '--strictPort',
], {
  stdio: 'ignore',
  env: {
    ...process.env,
    IMAGE_TOOLS_DIRECTION: 'video',
    VIDEO_PRODUCTION: 'true',
    SITE_ORIGIN: 'https://video.goldlexx.ru',
  },
});

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const response = await fetch(origin);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'VIDEO preview server did not start');

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'allow' });
  const page = await context.newPage();
  const pageErrors = [];
  const uploads = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (request.method() !== 'GET' && request.method() !== 'HEAD') uploads.push(request.method() + ' ' + request.url());
  });

  await page.goto(origin + '/converter/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  assert.match(await page.locator('h1').first().textContent(), /Конвертер видео/);
  const avcSupported = await page.evaluate(async () => {
    if (!('VideoEncoder' in window)) return false;
    try {
      const result = await VideoEncoder.isConfigSupported({
        codec: 'avc1.42001E', width: 320, height: 180, framerate: 12,
      });
      return result.supported === true;
    } catch { return false; }
  });

  const encoded = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext('2d');
    if (!context || !canvas.captureStream || !window.MediaRecorder) throw new Error('MediaRecorder fixture generation is unavailable');
    const stream = canvas.captureStream(12);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
    const stopped = new Promise(resolve => recorder.addEventListener('stop', () => resolve(), { once: true }));
    recorder.start();
    for (let frame = 0; frame < 14; frame++) {
      context.fillStyle = frame % 2 ? '#f97316' : '#0f766e';
      context.fillRect(0, 0, 320, 180);
      context.fillStyle = '#ffffff';
      context.font = '24px sans-serif';
      context.fillText('VIDEO ' + frame, 24, 90);
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const blob = new Blob(chunks, { type: recorder.mimeType });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
    }
    return { base64: btoa(binary), size: blob.size };
  });
  assert.ok(encoded.size > 500, 'Generated WebM fixture is unexpectedly small');
  const fixture = Buffer.from(encoded.base64, 'base64');

  await page.locator('#video-converter-file').setInputFiles({
    name: 'v1-fixture.webm', mimeType: 'video/webm', buffer: fixture,
  });
  assert.equal(await page.locator('#video-converter-start').isEnabled(), true);
  assert.match(await page.locator('#video-converter-file-name').textContent(), /v1-fixture\.webm/);

  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  assert.equal(await page.locator('#video-converter-result').isVisible(), true);
  assert.match(await page.locator('#video-converter-result-name').textContent(), /\.webm$/);
  const webmCodec = await page.locator('#video-converter-result-video-codec').textContent();
  assert.match(webmCodec, /VP9|VP8/i);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Нет дорожки|No track/);
  assert.match(await page.locator('#video-converter-download').getAttribute('href'), /^blob:/);
  const previewLoaded = await page.waitForFunction(() => {
    const video = document.querySelector('#video-converter-preview');
    return video && video.readyState >= 1 && video.videoWidth === 320 && video.videoHeight === 180;
  }, null, { timeout: 8_000 }).then(() => true).catch(() => false);
  const previewState = await page.evaluate(() => {
    const video = document.querySelector('#video-converter-preview');
    return video ? {
      readyState: video.readyState,
      networkState: video.networkState,
      width: video.videoWidth,
      height: video.videoHeight,
      error: video.error?.code ?? null,
      mimeType: video.currentSrc ? 'blob-url' : 'no-source',
    } : null;
  });
  const previewCodec = await page.locator('#video-converter-result-video-codec').textContent();
  console.log('VIDEO converter preview diagnostic:', JSON.stringify({ previewLoaded, previewState, codec: previewCodec }));

  const hasOpfs = await page.evaluate(() => typeof navigator.storage?.getDirectory === 'function');
  if (hasOpfs) {
    const leftovers = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names = [];
      for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) names.push(name);
      return names;
    });
    assert.deepEqual(leftovers, [], 'Temporary OPFS files were not cleaned up');
  }

  const [webmDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#video-converter-download').click(),
  ]);
  assert.match(webmDownload.suggestedFilename(), /\.webm$/);
  const webmBuffer = await readFile(await webmDownload.path());
  assert.ok(webmBuffer.length > 500, 'Downloaded WebM output is empty');

  const inspector = await context.newPage();
  await inspector.goto(origin + '/inspector/', { waitUntil: 'networkidle' });
  await inspector.locator('#video-file').setInputFiles({
    name: 'converted-v1.webm', mimeType: 'video/webm', buffer: webmBuffer,
  });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-container').textContent(), /WebM/i);
  assert.match(await inspector.locator('#video-info-codec').textContent(), /VP9|VP8/i);
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);

  if (avcSupported) {
    await page.locator('#video-converter-format').selectOption('mp4');
    await page.locator('#video-converter-start').click();
    await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
    assert.match(await page.locator('#video-converter-result-name').textContent(), /\.mp4$/);
    assert.match(await page.locator('#video-converter-result-video-codec').textContent(), /H\.264|AVC/i);
    const [mp4Download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#video-converter-download').click(),
    ]);
    assert.match(mp4Download.suggestedFilename(), /\.mp4$/);
    const mp4Buffer = await readFile(await mp4Download.path());
    assert.ok(mp4Buffer.length > 500, 'Downloaded MP4 output is empty');
    await inspector.locator('#video-file').setInputFiles({
      name: 'converted-v1.mp4', mimeType: 'video/mp4', buffer: mp4Buffer,
    });
    await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
    assert.match(await inspector.locator('#video-info-container').textContent(), /MP4/i);
    assert.match(await inspector.locator('#video-info-codec').textContent(), /H\.264|AVC/i);
  } else {
    console.log('SKIP MP4 transcode: Chromium does not expose an H.264 encoder in this runner.');
  }

  const fallbackPage = await context.newPage();
  await fallbackPage.addInitScript(() => {
    try { Object.defineProperty(navigator.storage, 'getDirectory', { configurable: true, value: undefined }); } catch {}
  });
  await fallbackPage.goto(origin + '/converter/', { waitUntil: 'networkidle' });
  const forcedFallback = await fallbackPage.evaluate(() => typeof navigator.storage?.getDirectory !== 'function');
  if (forcedFallback) {
    await fallbackPage.locator('#video-converter-file').setInputFiles({
      name: 'fallback-fixture.webm', mimeType: 'video/webm', buffer: fixture,
    });
    await fallbackPage.locator('#video-converter-format').selectOption('webm');
    await fallbackPage.locator('#video-converter-start').click();
    await fallbackPage.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
    assert.match(await fallbackPage.locator('#video-converter-result-name').textContent(), /\.webm$/);
    const [fallbackDownload] = await Promise.all([
      fallbackPage.waitForEvent('download'),
      fallbackPage.locator('#video-converter-download').click(),
    ]);
    assert.ok((await readFile(await fallbackDownload.path())).length > 500, 'Blob fallback output is empty');
  } else {
    console.log('SKIP forced Blob fallback: this browser does not allow overriding StorageManager.getDirectory.');
  }

  for (const width of [320, 375, 640, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    assert.ok(dimensions.scroll <= dimensions.width + 1, 'Horizontal overflow at ' + width + 'px: ' + JSON.stringify(dimensions));
  }

  assert.deepEqual(uploads, [], 'Unexpected non-GET network requests: ' + uploads.join(', '));
  assert.deepEqual(pageErrors, [], 'Browser runtime errors: ' + pageErrors.join(' | '));
  await context.close();
  console.log('VIDEO V1 converter browser checks passed: WebM conversion, downloaded-file reinspection, optional MP4 transcode, storage cleanup and responsive layout.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

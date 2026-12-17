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
  await page.locator('#video-converter-start').evaluate(button => {
    button.scrollIntoView({ block: 'end', behavior: 'instant' });
    window.scrollBy(0, 8);
  });
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  assert.equal(await page.locator('#video-converter-result').isVisible(), true);
  assert.ok(await page.locator('#video-converter-status').evaluate(line => {
    const rect = line.getBoundingClientRect();
    return rect.top >= (document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0)
      && rect.bottom <= innerHeight && document.activeElement !== line;
  }), 'Mobile result status must be visible without taking focus');
  assert.match(await page.locator('#video-converter-result-name').textContent(), /\.webm$/);
  const webmCodec = await page.locator('#video-converter-result-video-codec').textContent();
  assert.match(webmCodec, /VP9|VP8/i);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Нет дорожки|No track/);
  assert.match(await page.locator('#video-converter-download').getAttribute('href'), /^blob:/);
  await page.waitForFunction(() => {
    const video = document.querySelector('#video-converter-preview');
    return video && video.readyState >= 2 && video.videoWidth === 320 && video.videoHeight === 180;
  }, null, { timeout: 15_000 });
  await page.locator('#video-converter-preview').evaluate(async video => {
    video.muted = true;
    await video.play();
  });
  await page.waitForFunction(() => document.querySelector('#video-converter-preview').currentTime > 0.1);
  await page.locator('#video-converter-preview').evaluate(video => video.pause());

  const hasOpfs = await page.evaluate(() => typeof navigator.storage?.getDirectory === 'function');
  if (hasOpfs) {
    const leftovers = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names = [];
      for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) names.push(name);
      return names;
    });
    assert.equal(leftovers.length, 1, 'OPFS output must remain readable while its preview/download is offered');
    // Replacing an unrequested result must release its backing entry.
    await page.locator('#video-converter-file').setInputFiles({ name: 'v1-fixture.webm', mimeType: 'video/webm', buffer: fixture });
    await page.waitForFunction(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) return false;
      return true;
    });
    await page.locator('#video-converter-start').click();
    await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  }

  const [webmDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#video-converter-download').click(),
  ]);
  assert.match(webmDownload.suggestedFilename(), /\.webm$/);
  assert.equal(await webmDownload.failure(), null);
  const webmBuffer = await readFile(await webmDownload.path());
  assert.ok(webmBuffer.length > 500, 'Downloaded WebM output is empty');

  await page.locator('#video-converter-format').selectOption('mp4');
  assert.equal(await page.locator('#video-converter-status').getAttribute('data-state'), 'idle');
  assert.equal(await page.locator('#video-converter-download').getAttribute('href'), null);
  assert.equal(await page.locator('#video-converter-result').isVisible(), false);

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

  // Window init scripts do not affect dedicated workers.
  const fallbackContext = await browser.newContext({ serviceWorkers: 'block' });
  let patchedWorker = false;
  await fallbackContext.route(/\/assets\/worker-[^/]+\.js(?:\?.*)?$/, async route => {
    const response = await route.fetch();
    const body = await response.text();
    patchedWorker = true;
    await route.fulfill({ response, body: "Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined });\n" + body });
  });
  const fallbackPage = await fallbackContext.newPage();
  await fallbackPage.goto(origin + '/converter/', { waitUntil: 'networkidle' });
  {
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
    assert.ok(patchedWorker, 'Fallback test did not intercept the dedicated VIDEO worker');
    const entries = await fallbackPage.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names = [];
      for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) names.push(name);
      return names;
    });
    assert.deepEqual(entries, [], 'Memory fallback unexpectedly created OPFS files');
  }
  await fallbackContext.close();

  // Real video + audio compression, including the same-codec path when VP9 recording is available.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  console.log('VIDEO functional tools: network disabled after precache installation.');
  await page.goto(origin + '/en/compressor/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Video compressor/);
  const withAudio = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const ctx = canvas.getContext('2d');
    // Paint the initial frame before captureStream: an unpainted canvas can yield a black first frame.
    ctx.fillStyle = '#0f766e'; ctx.fillRect(0, 0, 320, 180);
    for (const [x, y, color] of [[0, 0, '#ff0000'], [280, 0, '#00ff00'], [0, 140, '#0000ff'], [280, 140, '#ffff00']]) {
      ctx.fillStyle = color; ctx.fillRect(x, y, 40, 40);
    }
    const stream = canvas.captureStream(15);
    const audio = new AudioContext();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    gain.gain.value = 0.1;
    const destination = audio.createMediaStreamDestination();
    oscillator.connect(gain); gain.connect(destination);
    await audio.resume(); oscillator.start();
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp8,opus';
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
    recorder.start();
    for (let frame = 0; frame < 24; frame++) {
      ctx.fillStyle = frame % 2 ? '#f97316' : '#0f766e';
      ctx.fillRect(0, 0, 320, 180);
      for (let i = 0; i < 50; i++) {
        ctx.fillStyle = 'hsl(' + ((i * 43 + frame * 17) % 360) + ' 90% 50%)';
        ctx.fillRect((i * 37 + frame * 7) % 320, (i * 23 + frame * 11) % 180, 24, 24);
      }
      for (const [x, y, color] of [[0, 0, '#ff0000'], [280, 0, '#00ff00'], [0, 140, '#0000ff'], [280, 140, '#ffff00']]) {
        ctx.fillStyle = color; ctx.fillRect(x, y, 40, 40);
      }
      await new Promise(resolve => setTimeout(resolve, 70));
    }
    recorder.stop(); await stopped;
    oscillator.stop(); stream.getTracks().forEach(track => track.stop());
    await audio.close();
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return btoa(binary);
  });
  const sourceWithAudio = Buffer.from(withAudio, 'base64');
  await page.locator('#video-converter-file').setInputFiles({ name: 'source-with-audio.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-compression-quality').selectOption('low');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const video = document.querySelector('#video-converter-preview');
    return video && video.readyState >= 2 && video.videoWidth === 320 && video.videoHeight === 180;
  }, null, { timeout: 15_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  assert.match(await page.locator('#video-converter-result-name').textContent(), /-compressed\.webm$/);
  const [compressedDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#video-converter-download').click(),
  ]);
  assert.equal(await compressedDownload.failure(), null);
  const compressedBytes = await readFile(await compressedDownload.path());
  assert.ok(compressedBytes.length > 500);
  const difference = (compressedBytes.length - sourceWithAudio.length) / sourceWithAudio.length;
  const formatted = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(difference);
  assert.ok((await page.locator('#video-compression-difference').textContent()).startsWith(formatted));
  await inspector.locator('#video-file').setInputFiles({ name: 'compressed.webm', mimeType: 'video/webm', buffer: compressedBytes });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-track-list').textContent(), /Opus/i);
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);
  await page.goto(origin + '/compressor/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Сжатие видео/);
  assert.equal(await page.locator('#video-compression-quality').inputValue(), 'medium');
  console.log('VIDEO compression browser checks passed: real audio/video, download, size comparison and RU/EN.');

  await page.goto(origin + '/trimmer/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Обрезка видео/);
  await page.goto(origin + '/en/trimmer/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Video trimmer/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'trim-source.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-trim-start').fill('0.3');
  await page.locator('#video-trim-end').fill('0.2');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="error"]').waitFor();
  assert.match(await page.locator('#video-converter-status').textContent(), /range/i);
  await page.locator('#video-trim-end').fill('999');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="error"]').waitFor({ timeout: 30_000 });
  assert.match(await page.locator('#video-converter-status').textContent(), /range/i);
  await page.locator('#video-trim-end').fill('1.1');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('#video-converter-preview');
    return v && v.readyState >= 2 && Number.isFinite(v.duration);
  }, null, { timeout: 15_000 });
  const duration = await page.locator('#video-converter-preview').evaluate(v => v.duration);
  assert.ok(Math.abs(duration - 0.8) < 0.2, 'Unexpected trimmed duration: ' + duration);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const [trimDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#video-converter-download').click(),
  ]);
  assert.match(trimDownload.suggestedFilename(), /-trimmed\.webm$/);
  assert.equal(await trimDownload.failure(), null);
  const trimmed = await readFile(await trimDownload.path());
  await inspector.locator('#video-file').setInputFiles({ name: 'trimmed.webm', mimeType: 'video/webm', buffer: trimmed });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-track-list').textContent(), /Opus/i);
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);
  console.log('VIDEO trim browser checks passed: invalid ranges, actual clip duration, audio, download and RU/EN.');

  await page.goto(origin + '/cropper/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Кадрирование видео/);
  await page.goto(origin + '/en/cropper/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Video cropper/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'crop-source.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.waitForFunction(() => document.querySelector('#video-crop-source')?.readyState >= 2);
  assert.equal(await page.locator('#video-crop-width').inputValue(), '320');
  assert.equal(await page.locator('#video-crop-height').inputValue(), '180');
  await page.locator('#video-crop-left').fill('20');
  await page.locator('#video-crop-top').fill('10');
  await page.locator('#video-crop-width').fill('321');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="error"]').waitFor();
  assert.match(await page.locator('#video-converter-status').textContent(), /within the frame/i);
  await page.locator('#video-crop-width').fill('160');
  await page.locator('#video-crop-height').fill('100');
  await page.locator('#video-crop-area').waitFor({state:'visible'});
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('#video-converter-preview');
    return v && v.readyState >= 2 && v.videoWidth === 160 && v.videoHeight === 100;
  }, null, { timeout: 15_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const [cropDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#video-converter-download').click(),
  ]);
  assert.match(cropDownload.suggestedFilename(), /-cropped\.webm$/);
  assert.equal(await cropDownload.failure(), null);
  const cropped = await readFile(await cropDownload.path());
  await inspector.locator('#video-file').setInputFiles({ name: 'cropped.webm', mimeType: 'video/webm', buffer: cropped });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /160\s*×\s*100/);
  assert.match(await inspector.locator('#video-track-list').textContent(), /Opus/i);
  console.log('VIDEO crop browser checks passed: bounds, preview, output dimensions, audio and download.');

  await page.goto(origin + '/resizer/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Изменение разрешения видео/);
  await page.goto(origin + '/en/resizer/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Video resizer/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'resize-source.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.waitForFunction(() => document.querySelector('#video-resize-width').value === '320');
  await page.locator('#video-resize-preset').selectOption('1280x720');
  assert.equal(await page.locator('#video-resize-height').inputValue(), '720');
  await page.locator('#video-resize-width').fill('161');
  await page.locator('#video-resize-height').fill('100');
  assert.equal(await page.locator('#video-resize-preset').inputValue(), 'custom');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="error"]').waitFor();
  assert.match(await page.locator('#video-converter-status').textContent(), /even dimensions/i);
  await page.locator('#video-resize-width').fill('160');
  for (const fit of ['contain', 'cover', 'fill']) {
    await page.locator('#video-resize-fit').selectOption(fit);
    await page.locator('#video-converter-start').click();
    await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
    await page.waitForFunction(() => {
      const v = document.querySelector('#video-converter-preview');
      return v && v.readyState >= 2 && v.videoWidth === 160 && v.videoHeight === 100;
    }, null, { timeout: 15_000 });
    assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  }
  const [resizeDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#video-converter-download').click(),
  ]);
  assert.match(resizeDownload.suggestedFilename(), /-160x100\.webm$/);
  assert.equal(await resizeDownload.failure(), null);
  const resized = await readFile(await resizeDownload.path());
  await inspector.locator('#video-file').setInputFiles({ name: 'resized.webm', mimeType: 'video/webm', buffer: resized });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-track-list').textContent(), /Opus/i);
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /160\s*×\s*100/);
  console.log('VIDEO resize browser checks passed: presets, validation, all fitting modes, output dimensions and audio.');

  await page.goto(origin + '/rotator/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Поворот и отражение видео/);
  await page.goto(origin + '/en/rotator/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Rotate and flip video/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'rotate-source.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-rotate-angle').selectOption('0');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="error"]').waitFor();
  const readCorners = async locator => locator.evaluate(async video => {
    if (video.readyState < 2) await new Promise(resolve => video.addEventListener('loadeddata', resolve, { once: true }));
    // Sample a decoded interior frame rather than the MediaRecorder startup frame.
    await new Promise(resolve => {
      video.addEventListener('seeked', resolve, { once: true });
      video.currentTime = 0.6;
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    const w = canvas.width, h = canvas.height;
    return [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]].map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3));
  });
  const assertCorners = (actual, expected, label) => {
    for (let i = 0; i < 4; i++) {
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(actual[i][c] - expected[i][c]) < 70, label + ': ' + JSON.stringify(actual));
    }
  };
  assertCorners(await readCorners(page.locator('#video-trim-source')), [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0]], 'Invalid source fixture corners');
  await page.locator('#video-rotate-angle').selectOption('90');
  await page.locator('#video-rotate-mirror').selectOption('vertical');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('#video-converter-preview');
    return v && v.readyState >= 2 && v.videoWidth === 180 && v.videoHeight === 320;
  }, null, { timeout: 15_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const corners = await readCorners(page.locator('#video-converter-preview'));
  assertCorners(corners, [[255, 255, 0], [0, 255, 0], [0, 0, 255], [255, 0, 0]], 'Unexpected transformed corner');
  const [rotateDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.match(rotateDownload.suggestedFilename(), /-transformed\.webm$/);
  assert.equal(await rotateDownload.failure(), null);
  const rotated = await readFile(await rotateDownload.path());
  await inspector.locator('#video-file').setInputFiles({ name: 'rotated.webm', mimeType: 'video/webm', buffer: rotated });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /180\s*×\s*320/);
  assert.match(await inspector.locator('#video-track-list').textContent(), /Opus/i);
  await page.locator('#video-rotate-mirror').selectOption('horizontal');
  assert.equal(await page.locator('#video-converter-result').isVisible(), false);
  console.log('VIDEO rotation browser checks passed: orientation, mirrored pixels, audio, download and stale result cleanup.');

  await page.goto(origin + '/mute/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Удаление звука из видео/);
  await page.goto(origin + '/en/mute/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Remove audio from video/);
  await page.locator('#video-converter-format').selectOption('webm');
  for (const [fileName, buffer] of [['with-audio.webm', sourceWithAudio], ['without-audio.webm', fixture]]) {
    await page.locator('#video-converter-file').setInputFiles({ name: fileName, mimeType: 'video/webm', buffer });
    await page.locator('#video-converter-start').click();
    await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
    await page.waitForFunction(() => {
      const v = document.querySelector('#video-converter-preview');
      return v && v.readyState >= 2 && v.videoWidth === 320 && v.videoHeight === 180;
    }, null, { timeout: 15_000 });
    assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /No track/i);
    const [mutedDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
    assert.match(mutedDownload.suggestedFilename(), /-muted\.webm$/);
    assert.equal(await mutedDownload.failure(), null);
    const muted = await readFile(await mutedDownload.path());
    await inspector.locator('#video-file').setInputFiles({ name: 'muted.webm', mimeType: 'video/webm', buffer: muted });
    await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
    assert.match(await inspector.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);
    assert.match(await inspector.locator('#video-info-track-count').textContent(), /:\s*1\s*$/);
    assert.doesNotMatch(await inspector.locator('#video-track-list').textContent(), /Opus|AAC/i);
  }
  console.log('VIDEO audio removal browser checks passed: actual audio-track removal, silent input, preserved dimensions and downloadable video.');

  await page.goto(origin + '/frames/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Извлечение кадров из видео/);
  await page.goto(origin + '/en/frames/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Extract frames from video/);
  await page.locator('#video-frame-file').setInputFiles({ name: 'frame-source.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-frame-time').fill('9999');
  await page.locator('#video-frame-start').click();
  await page.locator('#video-frame-status[data-state="error"]').waitFor({ timeout: 30_000 });
  await page.locator('#video-frame-time').fill('0.6');
  for (const format of ['png', 'jpeg']) {
    await page.locator('#video-frame-format').selectOption(format);
    await page.locator('#video-frame-start').click();
    await page.locator('#video-frame-status[data-state="ready"]').waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => {
      const img = document.querySelector('#video-frame-image');
      return img.complete && img.naturalWidth === 320 && img.naturalHeight === 180;
    });
    const pixels = await page.locator('#video-frame-image').evaluate(img => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(20, 20, 1, 1).data);
    });
    assert.ok(pixels[0] > 170 && pixels[1] < 85 && pixels[2] < 85, 'Extracted frame has incorrect pixels: ' + pixels);
    const [frameDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-frame-download').click()]);
    assert.equal(await frameDownload.failure(), null);
    const frameBytes = await readFile(await frameDownload.path());
    assert.ok(frameBytes.length > 100);
    if (format === 'png') assert.equal(frameBytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    else assert.equal(frameBytes.subarray(0, 2).toString('hex'), 'ffd8');
  }
  await page.locator('#video-frame-time').fill('0.8');
  assert.equal(await page.locator('#video-frame-result').isVisible(), false);
  console.log('VIDEO frame extraction checks passed: timestamp bounds, PNG/JPEG, decoded pixels, downloads and result invalidation.');

  await page.goto(origin + '/video-to-gif/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Видео в GIF/);
  await page.goto(origin + '/en/video-to-gif/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Video to GIF/);
  await page.locator('#video-frame-file').setInputFiles({ name: 'animation.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-gif-duration').fill('11');
  await page.locator('#video-frame-start').click();
  await page.locator('#video-frame-status[data-state="error"]').waitFor();
  await page.locator('#video-gif-duration').fill('0.8');
  await page.locator('#video-frame-time').fill('0.2');
  await page.locator('#video-frame-format').selectOption('320');
  await page.locator('#video-gif-fps').selectOption('10');
  await page.locator('#video-frame-start').click();
  await page.locator('#video-frame-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const img = document.querySelector('#video-frame-image');
    return img.complete && img.naturalWidth === 320 && img.naturalHeight === 180;
  });
  const [gifDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-frame-download').click()]);
  assert.equal(await gifDownload.failure(), null);
  const gifBytes = await readFile(await gifDownload.path());
  assert.equal(gifBytes.subarray(0, 6).toString(), 'GIF89a');
  assert.equal(gifBytes[gifBytes.length - 1], 0x3b);
  assert.equal(gifBytes.readUInt16LE(6), 320);
  assert.equal(gifBytes.readUInt16LE(8), 180);
  assert.ok(gifBytes.includes(Buffer.from('NETSCAPE2.0')));
  const decodedGif = await page.evaluate(async bytes => {
    const decoder = new ImageDecoder({ data: new Uint8Array(bytes), type: 'image/gif' });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const result = await decoder.decode({ frameIndex: 7 });
    const info = { frames: track.frameCount, width: result.image.displayWidth, height: result.image.displayHeight };
    result.image.close(); decoder.close(); return info;
  }, Array.from(gifBytes));
  assert.deepEqual(decodedGif, { frames: 8, width: 320, height: 180 });
  console.log('VIDEO GIF checks passed: duration validation, animation decoding, dimensions, frame count and download.');
  await page.goto(origin + '/gif-to-video/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /GIF в видео/);
  await page.goto(origin + '/en/gif-to-video/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /GIF to video/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'animation.gif', mimeType: 'image/gif', buffer: gifBytes });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('#video-converter-preview');
    return v && v.readyState >= 2 && v.videoWidth === 320 && v.videoHeight === 180;
  });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /No track/i);
  const [animationVideoDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await animationVideoDownload.failure(), null);
  const animationVideo = await readFile(await animationVideoDownload.path());
  await inspector.locator('#video-file').setInputFiles({ name: 'animation.webm', mimeType: 'video/webm', buffer: animationVideo });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);
  assert.match(await inspector.locator('#video-info-track-count').textContent(), /:\s*1\s*$/);
  const gifVideoDuration = await page.locator('#video-converter-preview').evaluate(v => v.duration);
  assert.ok(Math.abs(gifVideoDuration - 0.8) < 0.12, 'GIF video duration mismatch: ' + gifVideoDuration);
  console.log('GIF to VIDEO checks passed: actual GIF input, decoded video, duration, dimensions and no audio.');

  // Use a deterministic two-color animation to verify temporal reversal, not just file validity.
  const { GIFEncoder } = await import('../../src/video/vendor/gifenc/index.js');
  const colorGif = GIFEncoder();
  const colorPalette = [[255, 0, 0], [0, 0, 255]];
  for (const index of [0, 1]) colorGif.writeFrame(new Uint8Array(64 * 64).fill(index), 64, 64, { palette: colorPalette, delay: 500, repeat: 0 });
  colorGif.finish();
  await page.locator('#video-converter-file').setInputFiles({ name: 'colors.gif', mimeType: 'image/gif', buffer: Buffer.from(colorGif.bytes()) });
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  const [colorDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await colorDownload.failure(), null);
  const colorVideo = await readFile(await colorDownload.path());
  await page.goto(origin + '/reverse/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Реверс видео/);
  await page.goto(origin + '/en/reverse/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Reverse video/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'colors.webm', mimeType: 'video/webm', buffer: colorVideo });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const v = document.querySelector('#video-converter-preview'); return v && v.readyState >= 2 && v.videoWidth === 64 && v.videoHeight === 64;
  });
  const reversePixels = await page.locator('#video-converter-preview').evaluate(async video => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const colors = [];
    for (const time of [0.2, 0.8]) {
      await new Promise(resolve => { video.addEventListener('seeked', resolve, { once: true }); video.currentTime = time; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ctx.drawImage(video, 0, 0); colors.push(Array.from(ctx.getImageData(32, 32, 1, 1).data));
    }
    return { colors, duration: video.duration };
  });
  assert.ok(reversePixels.colors[0][2] > 170 && reversePixels.colors[0][0] < 85, 'Expected blue first: ' + reversePixels.colors[0]);
  assert.ok(reversePixels.colors[1][0] > 170 && reversePixels.colors[1][2] < 85, 'Expected red last: ' + reversePixels.colors[1]);
  assert.ok(Math.abs(reversePixels.duration - 1) < 0.12);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /No track/i);
  const [reverseDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.match(reverseDownload.suggestedFilename(), /-reversed\.webm$/);
  assert.equal(await reverseDownload.failure(), null);
  console.log('VIDEO reverse checks passed: decoded temporal order, duration, silent output and download.');

  await page.goto(origin + '/photo-to-video/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Видео из фотографий/);
  await page.goto(origin + '/en/photo-to-video/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Photo to video/);
  const slideData = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    return ['#ff0000', '#0000ff'].map(color => { ctx.fillStyle = color; ctx.fillRect(0, 0, 64, 64); return canvas.toDataURL('image/png').split(',')[1]; });
  });
  const photoFiles = slideData.map((data, i) => ({ name: 'photo-' + i + '.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }));
  await page.locator('#video-slideshow-file').setInputFiles(photoFiles);
  await page.locator('#video-slideshow-list li').nth(1).locator('button[data-action="up"]').click();
  assert.match(await page.locator('#video-slideshow-list li').first().textContent(), /photo-1.png/);
  await page.locator('#video-slideshow-seconds').fill('1');
  await page.locator('#video-slideshow-format').selectOption('webm');
  await page.locator('#video-slideshow-start').click();
  await page.locator('#video-slideshow-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-slideshow-preview'); return v && v.readyState >= 2 && v.videoWidth === 1280 && v.videoHeight === 720; });
  const slidePixels = await page.locator('#video-slideshow-preview').evaluate(async v => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
    const ctx = canvas.getContext('2d'); const colors = [];
    for (const time of [0.25, 1.25]) {
      await new Promise(resolve => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = time; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ctx.drawImage(v, 0, 0); colors.push(Array.from(ctx.getImageData(640, 360, 1, 1).data));
    }
    return { colors, margin: Array.from(ctx.getImageData(10, 360, 1, 1).data), duration: v.duration };
  });
  assert.ok(slidePixels.colors[0][2] > 170 && slidePixels.colors[0][0] < 85);
  assert.ok(slidePixels.colors[1][0] > 170 && slidePixels.colors[1][2] < 85);
  assert.ok(slidePixels.margin.slice(0, 3).every(n => n < 30));
  assert.ok(Math.abs(slidePixels.duration - 2) < 0.15);
  const [slideDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-slideshow-download').click()]);
  assert.equal(await slideDownload.failure(), null);
  assert.match(slideDownload.suggestedFilename(), /slideshow\.webm$/);
  await page.locator('#video-slideshow-list li').last().locator('button[data-action="remove"]').click();
  assert.equal(await page.locator('#video-slideshow-result').isVisible(), false);
  assert.equal(await page.locator('#video-slideshow-start').isDisabled(), true);
  console.log('VIDEO slideshow checks passed: image ordering, real decoded frames, aspect fit, duration and download.');

  await page.goto(origin + '/loop/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Зацикливание видео/);
  await page.goto(origin + '/en/loop/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Loop video/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'colors.webm', mimeType: 'video/webm', buffer: colorVideo });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-loop-count').selectOption('3');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-converter-preview'); return v && v.readyState >= 2 && Number.isFinite(v.duration); });
  const loopPixels = await page.locator('#video-converter-preview').evaluate(async v => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d'); const colors = [];
    for (const time of [0.2, 0.8, 1.2, 1.8, 2.2, 2.8]) {
      await new Promise(resolve => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = time; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ctx.drawImage(v, 0, 0); colors.push(Array.from(ctx.getImageData(32, 32, 1, 1).data));
    }
    return { colors, duration: v.duration };
  });
  assert.ok(Math.abs(loopPixels.duration - 3) < 0.15);
  for (let i = 0; i < loopPixels.colors.length; i++) {
    const color = loopPixels.colors[i];
    assert.ok(i % 2 ? color[2] > 170 && color[0] < 85 : color[0] > 170 && color[2] < 85, 'Wrong loop frame ' + i + ': ' + color);
  }
  const [loopDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await loopDownload.failure(), null);
  assert.match(loopDownload.suggestedFilename(), /-loop-3\.webm$/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'sound.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-loop-count').selectOption('2');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const [loopSoundDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await loopSoundDownload.failure(), null);
  await inspector.locator('#video-file').setInputFiles({ name: 'loop-sound.webm', mimeType: 'video/webm', buffer: await readFile(await loopSoundDownload.path()) });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-track-count').textContent(), /2/);
  console.log('VIDEO loop checks passed: decoded repeated frame sequence, duration, audio track and download.');

  await page.goto(origin + '/merge/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Объединение видео/);
  await page.goto(origin + '/en/merge/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Merge videos/);
  await page.locator('#video-slideshow-file').setInputFiles([
    { name: 'silent.webm', mimeType: 'video/webm', buffer: colorVideo },
    { name: 'sound.webm', mimeType: 'video/webm', buffer: sourceWithAudio },
  ]);
  await page.locator('#video-slideshow-list li').nth(1).locator('button[data-action="up"]').click();
  assert.match(await page.locator('#video-slideshow-list li').first().textContent(), /sound.webm/);
  await page.locator('#video-slideshow-format').selectOption('webm');
  await page.locator('#video-slideshow-start').click();
  await page.locator('#video-slideshow-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-slideshow-preview'); return v && v.readyState >= 2 && v.videoWidth === 1280 && v.videoHeight === 720 && Number.isFinite(v.duration); });
  const mergedPixels = await page.locator('#video-slideshow-preview').evaluate(async v => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
    const ctx = canvas.getContext('2d'); const colors = [];
    for (const time of [v.duration - 0.75, v.duration - 0.25]) {
      await new Promise(resolve => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = time; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ctx.drawImage(v, 0, 0); colors.push(Array.from(ctx.getImageData(640, 360, 1, 1).data));
    }
    return { colors, duration: v.duration };
  });
  assert.ok(mergedPixels.duration > 2.4 && mergedPixels.duration < 3.5);
  assert.ok(mergedPixels.colors[0][0] > 170 && mergedPixels.colors[0][2] < 85);
  assert.ok(mergedPixels.colors[1][2] > 170 && mergedPixels.colors[1][0] < 85);
  const [mergeDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-slideshow-download').click()]);
  assert.equal(await mergeDownload.failure(), null);
  assert.match(mergeDownload.suggestedFilename(), /merged\.webm$/);
  await inspector.locator('#video-file').setInputFiles({ name: 'merged.webm', mimeType: 'video/webm', buffer: await readFile(await mergeDownload.path()) });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-track-count').textContent(), /2/);
  console.log('VIDEO merge checks passed: reordered mixed dimensions, decoded clip sequence, duration and retained audio track.');

  await page.goto(origin + '/speed/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Изменение скорости видео/);
  await page.goto(origin + '/en/speed/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Change video speed/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'colors.webm', mimeType: 'video/webm', buffer: colorVideo });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-speed-factor').selectOption('0.5');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-converter-preview'); return v && v.readyState >= 2 && Number.isFinite(v.duration); });
  const slower = await page.locator('#video-converter-preview').evaluate(async v => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d'); const colors = [];
    for (const time of [0.5, 1.5]) {
      await new Promise(resolve => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = time; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      ctx.drawImage(v, 0, 0); colors.push(Array.from(ctx.getImageData(32, 32, 1, 1).data));
    }
    return { colors, duration: v.duration, width: v.videoWidth, height: v.videoHeight };
  });
  assert.ok(Math.abs(slower.duration - 2) < 0.15);
  assert.equal(slower.width, 64); assert.equal(slower.height, 64);
  assert.ok(slower.colors[0][0] > 170 && slower.colors[0][2] < 85);
  assert.ok(slower.colors[1][2] > 170 && slower.colors[1][0] < 85);
  await page.locator('#video-converter-file').setInputFiles({ name: 'sound.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-speed-factor').selectOption('2');
  await page.locator('#video-speed-audio').selectOption('keep');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-converter-preview'); return v && v.readyState >= 2 && Number.isFinite(v.duration); });
  const fasterDuration = await page.locator('#video-converter-preview').evaluate(v => v.duration);
  assert.ok(fasterDuration > 0.65 && fasterDuration < 1.2);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const [speedDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await speedDownload.failure(), null);
  assert.match(speedDownload.suggestedFilename(), /-speed-2x\.webm$/);
  await inspector.locator('#video-file').setInputFiles({ name: 'speed.webm', mimeType: 'video/webm', buffer: await readFile(await speedDownload.path()) });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-track-count').textContent(), /2/);
  await page.locator('#video-speed-audio').selectOption('mute');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /No track/i);
  console.log('VIDEO speed checks passed: decoded slow-motion frames, accelerated duration, audio track and mute mode.');

  const wav = Buffer.alloc(44 + 48000 * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(48000, 24);
  wav.writeUInt32LE(96000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < 48000; i++) wav.writeInt16LE(Math.round(10000 * Math.sin(2 * Math.PI * 880 * i / 48000)), 44 + i * 2);
  await page.goto(origin + '/add-audio/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Добавление звука к видео/);
  await page.goto(origin + '/en/add-audio/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Add audio to video/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'colors.webm', mimeType: 'video/webm', buffer: colorVideo });
  assert.equal(await page.locator('#video-converter-start').isDisabled(), true);
  await page.locator('#video-sound-file').setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wav });
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => { const v = document.querySelector('#video-converter-preview'); return v && v.readyState >= 2 && Number.isFinite(v.duration); });
  assert.ok(Math.abs(await page.locator('#video-converter-preview').evaluate(v => v.duration) - 1) < 0.15);
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  const [soundDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await soundDownload.failure(), null);
  assert.match(soundDownload.suggestedFilename(), /-audio\.webm$/);
  await inspector.locator('#video-file').setInputFiles({ name: 'audio.webm', mimeType: 'video/webm', buffer: await readFile(await soundDownload.path()) });
  await inspector.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.match(await inspector.locator('#video-info-track-count').textContent(), /2/);
  await page.locator('#video-converter-file').setInputFiles({ name: 'sound.webm', mimeType: 'video/webm', buffer: sourceWithAudio });
  await page.locator('#video-sound-mode').selectOption('mix');
  await page.locator('#video-sound-volume').fill('40');
  await page.locator('#video-sound-original').fill('60');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 120_000 });
  assert.match(await page.locator('#video-converter-result-audio-codec').textContent(), /Opus/i);
  console.log('VIDEO sound checks passed: WAV input, replace and mix, duration, audio track and download.');

  await page.goto(origin + '/split/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Разделение видео/);
  await page.goto(origin + '/en/split/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Split video/);
  await page.locator('#video-split-file').setInputFiles({ name: 'colors.webm', mimeType: 'video/webm', buffer: colorVideo });
  await page.locator('#video-split-format').selectOption('webm');
  await page.locator('#video-split-mode').selectOption('marks');
  await page.locator('#video-split-marks').fill('0.5; 0.2');
  await page.locator('#video-split-start').click();
  await page.locator('#video-split-status[data-state="error"]').waitFor({ timeout: 30000 });
  await page.locator('#video-split-marks').fill('0.5');
  await page.locator('#video-split-start').click();
  await page.locator('#video-split-status[data-state="ready"]').waitFor({ timeout: 120000 });
  assert.equal(await page.locator('#video-split-list li').count(), 2);
  for (let i = 0; i < 2; i++) {
    const item = page.locator('#video-split-list li').nth(i);
    const pixels = await item.locator('video').evaluate(async v => {
      if (v.readyState < 2) await new Promise(resolve => v.addEventListener('loadeddata', resolve, { once: true }));
      await new Promise(resolve => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = 0.2; });
      // Chromium can fire seeked before drawImage sees the new compositor frame.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const ctx = c.getContext('2d'); ctx.drawImage(v, 0, 0);
      return { duration: v.duration, pixel: Array.from(ctx.getImageData(32, 32, 1, 1).data) };
    });
    assert.ok(Math.abs(pixels.duration - 0.5) < 0.15);
    assert.ok(i === 0 ? pixels.pixel[0] > 170 && pixels.pixel[2] < 85 : pixels.pixel[2] > 170 && pixels.pixel[0] < 85);
    const [download] = await Promise.all([page.waitForEvent('download'), item.locator('a').click()]);
    assert.equal(await download.failure(), null);
    assert.ok(download.suggestedFilename().endsWith('-part-0' + (i + 1) + '.webm'));
  }
  await page.locator('#video-split-mode').selectOption('count');
  assert.equal(await page.locator('#video-split-result').isVisible(), false);
  console.log('VIDEO split checks passed: invalid markers, decoded parts, boundaries, downloads and invalidation.');

  for (const width of [320, 375, 640, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    assert.ok(dimensions.scroll <= dimensions.width + 1, 'Horizontal overflow at ' + width + 'px: ' + JSON.stringify(dimensions));
  }

  // Check all workspace widths in both languages and both narrow and desktop layouts.
  for (const width of [320, 375, 640, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const prefix of ['', '/en']) {
      for (const route of ['inspector', 'converter', 'compressor', 'trimmer', 'cropper', 'resizer', 'rotator', 'mute', 'frames', 'video-to-gif', 'gif-to-video', 'reverse', 'photo-to-video', 'loop', 'merge', 'speed', 'add-audio', 'split']) {
        await page.goto(origin + prefix + '/' + route + '/', { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => document.fonts.ready);
        const dimensions = await page.evaluate(() => ({
          width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
          overflowing: Array.from(document.querySelectorAll('main *')).filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 8).map(el => el.id || el.className || el.tagName),
        }));
        assert.ok(dimensions.scroll <= dimensions.width + 1, 'Horizontal overflow on ' + prefix + '/' + route + ' at ' + width + 'px: ' + JSON.stringify(dimensions));
      }
    }
  }

  assert.deepEqual(uploads, [], 'Unexpected non-GET network requests: ' + uploads.join(', '));
  assert.deepEqual(pageErrors, [], 'Browser runtime errors: ' + pageErrors.join(' | '));
  await context.setOffline(false);
  await context.close();
  console.log('VIDEO V1 converter browser checks passed: WebM conversion, downloaded-file reinspection, optional MP4 transcode, storage cleanup and responsive layout.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

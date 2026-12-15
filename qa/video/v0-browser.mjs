import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4187;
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

  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  assert.match(await page.locator('h1').first().textContent(), /Инструменты для видео/);
  assert.equal(await page.locator('[data-related-tool="audio-extract"]').getAttribute('href'), 'https://audio.goldlexx.ru/extract/');
  await page.locator('#mobile-menu-toggle').click();
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'true');
  const drawerState = await page.locator('#mobile-drawer').evaluate(el => ({
    hidden: el.hidden,
    display: getComputedStyle(el).display,
    visibility: getComputedStyle(el).visibility,
  }));
  assert.equal(drawerState.hidden, false, 'Mobile drawer remained hidden');
  assert.notEqual(drawerState.display, 'none', 'Mobile drawer is display:none');
  assert.equal(drawerState.visibility, 'visible', 'Mobile drawer is not visible');
  const themeState = await page.locator('#mobile-drawer [data-mobile-theme]').evaluate(el => ({
    display: getComputedStyle(el).display,
    rect: el.getBoundingClientRect().toJSON(),
  }));
  assert.notEqual(themeState.display, 'none', 'Mobile theme control is display:none');
  assert.ok(themeState.rect.width > 0 && themeState.rect.height > 0, 'Mobile theme control has no layout box');
  await page.locator('#mobile-drawer [data-mobile-theme]').evaluate(el => el.click());
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.locator('#mobile-drawer a[data-lang-switch="en"]').evaluate(el => el.click());
  await page.waitForURL('**/en/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.match(await page.locator('h1').first().textContent(), /Video tools/);
  assert.equal(await page.locator('[data-related-tool="audio-extract"]').getAttribute('href'), 'https://audio.goldlexx.ru/en/extract/');

  await page.goto(origin + '/inspector/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  await page.goto(origin + '/en/inspector/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.match(await page.locator('h1').first().textContent(), /Video inspector/);
  await page.goto(origin + '/converter/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  assert.match(await page.locator('h1').first().textContent(), /Конвертер видео/);
  await page.goto(origin + '/en/converter/', { waitUntil: 'networkidle' });
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.match(await page.locator('h1').first().textContent(), /Video converter/);
  assert.equal(await page.locator('[data-related-tool="audio-extract"]').getAttribute('href'), 'https://audio.goldlexx.ru/en/extract/');
  await page.goto(origin + '/inspector/', { waitUntil: 'networkidle' });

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
    return { base64: btoa(binary), size: blob.size, type: blob.type };
  });
  assert.ok(encoded.size > 500, 'Generated WebM fixture is unexpectedly small');
  await page.locator('#video-file').setInputFiles({
    name: 'v0-fixture.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from(encoded.base64, 'base64'),
  });
  await page.locator('#video-status[data-state="ready"]').waitFor({ timeout: 30_000 });
  assert.equal(await page.locator('#video-file-info').isVisible(), true);
  assert.match(await page.locator('#video-info-container').textContent(), /WebM/i);
  assert.match(await page.locator('#video-info-resolution').textContent(), /320\s*×\s*180/);
  assert.match(await page.locator('#video-info-codec').textContent(), /VP8/i);
  assert.match(await page.locator('#video-info-duration').textContent(), /\d+:\d+/);
  assert.equal(await page.locator('#video-preview-panel').isVisible(), true);
  assert.match(await page.locator('#video-preview').getAttribute('src'), /^blob:/);
  await page.waitForFunction(() => {
    const video = document.querySelector('#video-preview');
    return video && video.readyState >= 1 && video.videoWidth === 320 && video.videoHeight === 180;
  }, null, { timeout: 10_000 });
  assert.ok((await page.locator('#video-track-list').textContent()).includes('VP8'));

  await page.locator('#video-file').setInputFiles({
    name: 'invalid.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from('not a valid video container'),
  });
  await page.locator('#video-status[data-state="error"]').waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('#video-file-info').isVisible(), false, 'Invalid input left stale metadata visible');
  assert.equal(await page.locator('#video-preview').getAttribute('src'), null, 'Invalid input left a stale preview URL');

  for (const width of [320, 375, 640, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    assert.ok(dimensions.scroll <= dimensions.width + 1, 'Horizontal overflow at ' + width + 'px: ' + JSON.stringify(dimensions));
  }

  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    if (!navigator.serviceWorker.controller) await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.match(await page.locator('h1').first().textContent(), /Информация о видео/);
  const offlineRoutes = ['', 'inspector/', 'converter/', 'compressor/', 'trimmer/', 'cropper/', 'resizer/', 'rotator/', 'mute/', 'frames/', 'video-to-gif/', 'gif-to-video/', 'reverse/', 'photo-to-video/', 'loop/', 'merge/', 'speed/', 'add-audio/', 'split/'];
  for (const prefix of ['', 'en/']) for (const route of offlineRoutes) {
    const response = await page.goto(origin + '/' + prefix + route, { waitUntil: 'domcontentloaded' });
    assert.ok(response?.ok(), 'Offline route unavailable: ' + prefix + route);
    assert.equal(await page.locator('html').getAttribute('lang'), prefix ? 'en' : 'ru');
    assert.equal(await page.locator('h1').count(), 1);
    assert.ok(await page.locator('h1').first().textContent());
  }
  console.log('VIDEO offline shell: all 38 RU/EN pages opened without network.');
  await context.setOffline(false);

  assert.deepEqual(uploads, [], 'Unexpected non-GET network requests: ' + uploads.join(', '));
  assert.deepEqual(pageErrors, [], 'Browser runtime errors: ' + pageErrors.join(' | '));
  await context.close();
  console.log('VIDEO V0 browser checks passed: RU/EN, theme, mobile, real WebM inspection, local preview and offline shell.');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}

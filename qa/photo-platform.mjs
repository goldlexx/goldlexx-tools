import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';

const origin = process.env.PHOTO_QA_ORIGIN ?? 'http://127.0.0.1:4192';
const output = resolve(process.env.PHOTO_QA_OUTPUT ?? 'qa-results/photo-platform');
const offline = process.argv.includes('--offline');
const cases = {
  compress: ['alpha.png', 'png'],
  'compress-target': ['exif-1.jpg', 'jpg'],
  resize: ['alpha.png', 'png', '[data-resize-mode="percent"]'],
  convert: ['alpha.png', 'avif', '[data-convert-format="image/avif"]'],
  crop: ['alpha.png', 'jpg', '[data-crop-ratio="1:1"]'],
  rotate: ['alpha.png', 'png'],
  adjust: ['alpha.png', 'png'],
  'photo-to-pdf': ['exif-1.jpg', 'pdf', '[data-pdf-format="fit"]'],
  watermark: ['alpha.png', 'png'],
  'remove-exif': ['exif-1.jpg', 'jpg'],
  collage: [['alpha.png', 'alpha.webp'], 'jpg'],
  'heic-to-jpg': ['sample.heic', 'jpg'],
};

const mediaTypes = { png: 'image/png', jpg: 'image/jpeg', avif: 'image/avif', pdf: 'application/pdf' };
const report = [];
await mkdir(output, { recursive: true });

for (const engine of offline ? [chromium] : [chromium, firefox, webkit]) {
  const browser = await engine.launch();
  try {
    for (const lang of ['ru', 'en']) {
      const context = await browser.newContext({
        colorScheme: lang === 'ru' ? 'light' : 'dark',
        viewport: { width: 1280, height: 900 },
      });
      await context.addInitScript(() => {
        const types = new Map();
        const create = URL.createObjectURL;
        URL.createObjectURL = blob => {
          const url = create(blob);
          types.set(url, blob.type);
          return url;
        };
        document.addEventListener('click', event => {
          if (event.target instanceof HTMLAnchorElement && event.target.hasAttribute('download')) {
            window.qaDownload = { url: event.target.href, name: event.target.download, type: types.get(event.target.href) };
            if (event.target.download.endsWith('.avif') && navigator.userAgent.includes('Firefox/')) {
              // Playwright's Firefox does not emit a download event for AVIF.
              event.preventDefault();
            }
          }
        }, { capture: true });
      });
      const page = await context.newPage();
      const errors = [];
      const unexpected = [];
      page.on('pageerror', error => errors.push(error.message));
      context.on('request', request => {
        const url = new URL(request.url());
        if (url.protocol === 'data:') return;
        if (url.origin !== origin || request.method() !== 'GET') unexpected.push(url.href);
      });
      if (offline) {
        await page.goto(origin + '/');
        await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
        await context.setOffline(true);
      }
      for (const [tool, [files, ext, setting]] of Object.entries(cases)) {
        const path = (lang === 'en' ? '/en/' : '/') + tool + '/';
        const label = [engine.name(), lang, tool].join('-');
        assert.equal((await page.goto(origin + path)).status(), 200, label);
        assert.equal(await page.locator('html').getAttribute('lang'), lang);
        await page.locator('#tool-file-input').setInputFiles([files].flat().map(file => resolve('qa/fixtures', file)));
        if (setting) await page.locator(setting).click();
        if (tool === 'adjust') await page.locator('#adjust-brightness').fill('15');
        await page.locator('#compress-start').click();
        const button = page.locator('#compress-download');
        await button.waitFor({ timeout: 20000 });
        const expectDownload = ext !== 'avif' || engine !== firefox;
        const pending = expectDownload ? page.waitForEvent('download') : undefined;
        await button.focus();
        await page.keyboard.press('Enter');
        const download = await pending;
        const { name, type, url } = await page.evaluate(() => window.qaDownload);
        if (download) assert.equal(download.suggestedFilename(), name, label);
        assert.ok(name.endsWith('.' + ext), label + ' ' + name);
        assert.equal(type, mediaTypes[ext], label);
        const artifact = resolve(output, label + '.' + ext);
        if (download) {
          await download.saveAs(artifact);
        } else {
          const bytes = await page.evaluate(async url => [...new Uint8Array(await (await fetch(url)).arrayBuffer())], url);
          await writeFile(artifact, Buffer.from(bytes));
        }
        report.push({ engine: engine.name(), version: browser.version(), lang, tool, name, artifact, offline, downloadEvent: Boolean(download) });
        await writeFile(resolve(output, 'matrix.json'), JSON.stringify(report, null, 2));
      }
      if (offline) {
        const other = lang === 'ru' ? 'en' : 'ru';
        await page.locator(`#lang-switch [data-lang-switch="${other}"]`).click();
        await page.waitForFunction(lang => document.documentElement.lang === lang, other);
        assert.equal(await page.locator('#photo-name').innerText(), 'sample.heic');
        await page.locator('#compress-download').waitFor();
      }
      assert.deepEqual(errors, [], engine.name() + ' ' + lang);
      assert.deepEqual(unexpected, [], engine.name() + ' ' + lang);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
console.log(`${report.length} PHOTO outputs with matching MIME and extension (${report.filter(row => row.downloadEvent).length} browser download events)`);

import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { readFile } from 'node:fs/promises';

const server = await preview({
  configFile: false, appType: 'mpa', build: { outDir: 'dist-audio' },
  preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  browser = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.addInitScript(() => {
    window.addEventListener('pageshow', event => {
      if (event.persisted) sessionStorage.setItem('restored-audio-page', location.pathname);
    });
  });
  const origin = server.resolvedUrls.local[0];
  const tool = origin + 'en/convert/';
  await page.goto(tool);
  const run = page.locator('#audio-convert-run');
  const status = page.locator('#audio-status');
  const wav = Buffer.alloc(44 + 8000 * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(16000, 40);
  wav.writeInt16LE(12000, 44);
  const upload = () => page.locator('#audio-file').setInputFiles({
    name: 'probe.wav', mimeType: 'audio/wav', buffer: wav,
  });
  await upload();
  await page.waitForFunction(() => !document.querySelector('#audio-convert-run').disabled);
  await page.goto(origin + 'en/');
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForFunction(() => sessionStorage.getItem('restored-audio-page') === location.pathname, null, { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector('#audio-convert-run').disabled);
  assert.doesNotMatch(await status.textContent(), /probe\.wav/);
  await upload();
  await page.waitForFunction(() => !document.querySelector('#audio-convert-run').disabled);
  await run.click();
  const button = page.locator('#audio-download');
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const output = await readFile(await download.path());
  assert.equal(output.toString('ascii', 0, 4), 'RIFF');
  assert.equal(output.toString('ascii', 8, 12), 'WAVE');
  assert.equal(output.readInt16LE(44), 12000);
  console.log('AUDIO back/forward cache: workspace cleared, conversion and PCM download PASS');
} finally {
  await browser?.close();
  await server.close();
}

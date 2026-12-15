import assert from 'node:assert/strict';
import {resolve} from 'node:path';

// Exercise the real compiled workspace. The test pauses only the first Blob
// read inside a ZIP operation, never production logic or a codec.
export async function verifyPhotoLifecycle(page, url) {
  const fixture = name => resolve('qa/fixtures', name);
  const input = page.locator('#tool-file-input');
  const start = page.locator('#compress-start');
  const download = page.locator('#compress-download');
  const all = page.locator('#compress-download-all');
  await page.setViewportSize({width: 1280, height: 900});
  await page.goto(url + '/crop/');
  await input.setInputFiles(fixture('exif-1.jpg'));
  await start.click();
  await download.waitFor();
  await page.evaluate(() => {
    const revoke = URL.revokeObjectURL;
    window.releasedUrls = [];
    URL.revokeObjectURL = url => { window.releasedUrls.push(url); revoke(url); };
    document.addEventListener('click', event => {
      if (event.target.matches('a[download]')) window.cropDownload = event.target.href;
    }, true);
  });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  assert.ok(await file.path());
  await input.setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('not a photo')});
  await page.locator('#tool-alert').waitFor();
  assert.ok(await download.isVisible(), 'bad replacement must not discard the old export');
  await input.setInputFiles(fixture('alpha.png'));
  await page.waitForFunction(() => document.querySelector('#photo-name')?.textContent === 'alpha.png');
  assert.ok(await page.evaluate(() => window.releasedUrls.includes(window.cropDownload)));
  assert.ok(await download.isHidden());

  await page.goto(url + '/compress/');
  await input.setInputFiles(['exif-1.jpg','exif-2.jpg'].map(fixture));
  await start.click();
  await all.waitFor();
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    window.clicks = [];
    document.addEventListener('click', event => {
      if (event.target.matches('a[download]')) window.clicks.push(event.target.download);
    }, true);
    Blob.prototype.arrayBuffer = function () {
      Blob.prototype.arrayBuffer = read;
      return new Promise(resolve => {
        window.finishRead = async () => { resolve(await read.call(this)); };
      });
    };
    document.querySelector('#compress-download-all').click();
  });
  await page.waitForFunction(() => !!window.finishRead);
  assert.ok(await all.isDisabled());
  await page.locator('#quality').fill('40');
  await page.locator('#quality').dispatchEvent('input');
  await page.evaluate(() => window.finishRead());
  assert.ok(await all.isHidden());
  assert.ok(await all.isEnabled(), 'cancelled ZIP must release its lock immediately');
  assert.deepEqual(await page.evaluate(() => window.clicks), []);
  const switchToEnglish = page.locator('#lang-switch [data-lang-switch="en"]');
  page.once('dialog', dialog => dialog.dismiss());
  await switchToEnglish.click();
  assert.equal(await page.locator('#queue-tabs .q-tab').count(), 2);
  assert.equal(await page.locator('#quality').inputValue(), '40');
  await start.click();
  await all.waitFor();
  const [zip] = await Promise.all([page.waitForEvent('download'), all.click()]);
  assert.match(zip.suggestedFilename(), /\.zip$/);
  assert.equal(await page.evaluate(() => window.clicks.length), 1);
  page.once('dialog', dialog => dialog.accept());
  await switchToEnglish.click();
  await page.waitForURL('**/en/compress/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
}

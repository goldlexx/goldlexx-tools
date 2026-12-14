import assert from 'node:assert/strict';

export const waitForPortalWorker = page => page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

export async function verifyPortalInteraction(page) {
  await page.locator('#portal-title').waitFor();
  assert.equal(await page.locator('.portal-directions .direction-card').count(),4);
  const planned = page.locator('.portal-directions .direction-card--planned');
  assert.equal(await planned.count(),1);
  assert.equal(await page.locator('.portal-directions a.direction-card--planned').count(),0);
  const lang = await page.locator('html').getAttribute('lang');
  assert.equal((await planned.locator('h3').innerText()).trim(),lang==='en'?'Video':'Видео');
  assert.equal((await planned.locator('p').innerText()).trim(),lang==='en'?'Convert, compress and edit video.':'Конвертация, сжатие и редактирование видео.');
  assert.equal(await planned.getAttribute('data-palette'),'orange');
  const viewport=page.viewportSize();
  const columns=()=>page.locator('.portal-directions').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(await columns(),1,'mobile direction grid');
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await columns(),2,'desktop direction grid');
  await page.setViewportSize(viewport);
  await page.locator('#portal-tool-search').fill('HEIC');
  await page.locator('#portal-search-results a[href*="heic-to-jpg"]').first().waitFor();
  const theme = await page.locator('html').getAttribute('data-theme');
  await page.locator('#mobile-menu-toggle').click();
  await page.locator('#mobile-drawer').waitFor();
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'true');
  await page.locator('[data-mobile-theme]').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme === 'dark' ? 'light' : 'dark');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#mobile-menu-toggle').getAttribute('aria-expanded'), 'false');
  const fonts = await page.evaluate(async () => {
    const faces = await document.fonts.load('700 16px "Manrope Variable"', 'Фото IMAGE');
    return [getComputedStyle(document.body).fontFamily, faces.length, faces.every(face => face.status === 'loaded')];
  });
  assert.match(fonts[0], /Manrope Variable/);
  assert.ok(fonts[1] >= 2 && fonts[2], 'Both Manrope subsets loaded');
}

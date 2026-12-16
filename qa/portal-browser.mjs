import assert from 'node:assert/strict';

export const waitForPortalWorker = page => page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

export async function verifyPortalInteraction(page) {
  await page.locator('#portal-title').waitFor();
  assert.equal(await page.locator('.portal-directions .direction-card').count(),4);
  assert.equal(await page.locator('.portal-directions .direction-card--planned').count(),0);
  for (const [palette,count] of Object.entries({blue:15,violet:14,teal:16,orange:20})) {
    const badge=page.locator(`.direction-card[data-palette="${palette}"] .direction-card__top span`);
    assert.equal(parseInt(await badge.innerText(),10),count);
  }
  assert.equal(await page.locator('.portal-directions .direction-card__top span').evaluateAll(nodes=>nodes.reduce((sum,node)=>sum+parseInt(node.textContent,10),0)),65);
  const lang = await page.locator('html').getAttribute('lang');
  const videoHome = 'https://video.goldlexx.ru' + (lang==='en'?'/en/':'/');
  const video = page.locator('.portal-directions a.direction-card[data-palette="orange"]');
  assert.equal(await video.getAttribute('href'),videoHome);
  assert.equal((await video.locator('h3').innerText()).trim(),lang==='en'?'Video':'Видео');
  assert.match(await video.innerText(),lang==='en'?/20 tools/:/20 инструментов(?:\s|$)/);
  assert.match(await page.locator('#portal-title').innerText(),lang==='en'?/audio and video/:/аудио и видео/);
  assert.equal(await page.locator('#section-video').getAttribute('href'),videoHome);
  assert.equal(await page.locator('#mobile-section-video').getAttribute('href'),videoHome);
  assert.equal(await page.locator('.footer-directions a[href="'+videoHome+'"]').count(),1);
  assert.ok(await page.locator('.portal-popular a[href*="video.goldlexx.ru"]').count()>=2);
  assert.ok(await page.locator('.portal-popular a[href*="audio.goldlexx.ru"]').count()>=2);
  const viewport=page.viewportSize();
  const columns=()=>page.locator('.portal-directions').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(await columns(),1,'mobile direction grid');
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await columns(),2,'desktop direction grid');
  for(const width of [768,820,1024,1440]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'Header/page overflow '+width);
  }
  await page.setViewportSize(viewport);
  await page.locator('#portal-tool-search').fill(lang==='ru'?'сжатие видео':'video compressor');
  await page.locator('#portal-search-results a[href="'+videoHome+'compressor/"]').waitFor();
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

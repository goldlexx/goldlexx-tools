// Run after the production-like direction builds (qa:release-tools builds).
import {preview} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await preview({configFile:false,appType:'mpa',build:{outDir:'dist-audio'},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch();
try {
  for (const prefix of ['', 'en/']) {
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:640}});
    const press=key=>page.keyboard.press(key);
    const dialog=page.locator('#tool-search-dialog');
    const toggle=dialog.getByRole('switch');
    const close=async()=>{await press('Escape');await dialog.waitFor({state:'detached'});};
    await page.goto(server.resolvedUrls.local[0]+prefix+'record/');
    assert.equal(await page.getByRole('timer',{name:/./}).getAttribute('aria-live'),'off');
    await press('/');
    assert.equal(await page.locator(':focus').getAttribute('id'),'global-tool-search');
    await press('Tab');
    assert.equal(await toggle.evaluate(el=>el===document.activeElement),true);
    await press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    await close();
    await page.reload();
    await press('/');
    assert.equal(await dialog.count(),0);
    await page.locator('#tool-search-toggle').focus();
    await press('Enter');
    assert.equal(await toggle.getAttribute('aria-checked'),'false');
    await press('Tab');
    await press('Enter');
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await close();
    assert.equal(await page.locator(':focus').getAttribute('id'),'tool-search-toggle');
    await press('/');
    assert.equal(await page.locator(':focus').getAttribute('id'),'global-tool-search');
    await page.close();
    console.log(prefix||'ru/', 'timer, slash off/reload/on, keyboard, Escape focus: PASS');
  }
} finally {
  await browser.close();
  await server.close();
}

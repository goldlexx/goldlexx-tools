// Run after IMAGE_TOOLS_DIRECTION=documents npm run build
import {preview} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await preview({configFile:false,appType:'mpa',build:{outDir:'dist-documents'},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch();
try {
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:640},isMobile:true,hasTouch:true});
  const sel=k=>page.locator('[data-doc-'+k+']');
  const atBottom=()=>sel('run').evaluate(b=>b.scrollIntoView({block:'end',behavior:'instant'}));
  for (const prefix of ['', 'en/']) {
    await page.goto(server.resolvedUrls.local[0]+prefix+'documents/pdf-protect/');
    await sel('input').setInputFiles('qa/fixtures/d3/p0-bilingual.pdf');
    await sel('run').waitFor();
    await atBottom();
    await sel('run').click();
    await sel('error').waitFor();
    const err=await sel('error').boundingBox();
    assert.ok(err.y>=0&&err.y+err.height<=640,'Invalid password feedback clipped');
    await sel('password').fill('synthetic-password');
    await sel('confirmation').fill('synthetic-password');
    await atBottom();
    await sel('run').click();
    const download=sel('results').locator('button').first();
    await download.waitFor();
    const box=await download.boundingBox();
    assert.ok(box.y>=0&&box.y+box.height<=640,'Download clipped');
    console.log(prefix||'ru/',{err,box});
  }
} finally {await browser.close();await server.close()}

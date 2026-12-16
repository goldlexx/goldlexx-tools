import {preview} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await preview({configFile:false,appType:'mpa',build:{outDir:'dist-documents'},preview:{host:'127.0.0.1',port:0}});
const browser=await chromium.launch();
try{
 const page=await browser.newPage({serviceWorkers:'block'});page.setDefaultTimeout(30000);
 const sel=k=>page.locator('[data-doc-'+k+']');
 for (const prefix of ['', 'en/']) for (const op of ['crop','split','rotate','text','organize','watermark','number']){
  await page.goto(server.resolvedUrls.local[0]+prefix+'documents/pdf-'+op+'/');
  await sel('input').setInputFiles('qa/fixtures/d3/p0-bilingual.pdf');
  await page.waitForFunction(()=>!document.querySelector('[data-doc-queue]').hidden && document.querySelector('[data-doc-cancel]').disabled);
  if(op==='split')await sel('ranges').fill('1');
  if(op==='rotate')await sel('all').click();
  if(op==='organize')await page.locator('[data-doc-turn="90"]').click();
  if(op==='watermark')await sel('text').fill('Simple');
  if(op==='crop')assert.match(await page.locator('.doc-warning').innerText(),prefix?/recover|restore|does not/i:/не удаляет скрытые данные/i);
  if(await sel('ack').count())await sel('ack').check();
  await sel('run').click();await sel('results').locator('button').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-doc-cancel]').disabled);
  const old=await sel('status').innerText();
  if(op==='crop')await sel('crop-range').fill('1');
  if(op==='split')await sel('ranges').fill('');
  if(op==='rotate'||op==='organize')await sel('none').click();
  if(op==='text')await sel('separate').click();
  if(op==='watermark')await sel('text').fill('Changed');
  if(op==='number')await sel('start').fill('6');
  const current=await sel('status').innerText();
  console.log(prefix||'ru/',op,JSON.stringify({old,current,downloads:await sel('results').locator('button').count()}));
  assert.equal(await sel('results').locator('button').count(),0);
  assert.ok(old.length>0);assert.equal(current,'');
 }
} finally{await browser.close();await server.close()}

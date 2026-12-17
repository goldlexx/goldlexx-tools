import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
const origin='http://127.0.0.1:4178';
const routes=['/','/convert/','/compress/','/extract/','/trim/','/ringtone/','/split/','/silence/','/denoise/','/equalizer/','/pitch/','/reverse/','/record/','/metadata/','/merge/','/volume/','/speed/','/en/','/en/convert/','/en/compress/','/en/extract/','/en/trim/','/en/ringtone/','/en/split/','/en/silence/','/en/denoise/','/en/equalizer/','/en/pitch/','/en/reverse/','/en/record/','/en/metadata/','/en/merge/','/en/volume/','/en/speed/'];
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4178','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/');if(response.ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)throw new Error('AUDIO production preview exited before starting');
    await sleep(250);
  }
  assert.ok(ready,'AUDIO production preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const context=await browser.newContext();
  const page=await context.newPage();
  const external=[],nonGet=[];
  page.on('request',request=>{
    if(new URL(request.url()).origin!==origin)external.push(request.url());
    if(!['GET','HEAD'].includes(request.method()))nonGet.push({url:request.url(),method:request.method()});
  });
  for(const route of routes){
    await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('.site-header').count(),1,'header missing '+route);
    assert.equal(await page.locator('.site-footer').count(),1,'footer missing '+route);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'),'index,follow');
    assert.ok(await page.locator('link[rel="canonical"]').getAttribute('href'));
    assert.equal(await page.locator('script[type="application/ld+json"]').count(),1);
  }
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#section-audio').count(),1,'AUDIO must appear in top navigation');
  assert.equal(await page.locator('#section-images').count(),1,'PHOTO must appear in top navigation');
  assert.equal(await page.locator('#section-documents').count(),1,'DOCUMENTS must appear in top navigation');
  assert.equal(await page.locator('.audio-home__trust').count(),0,'redundant trust strip must be removed');
  assert.equal(await page.locator('.audio-preview-note').count(),0,'redundant intro note must be removed');
  assert.equal(await page.locator('.audio-active-card').count(),16,'sixteen active tools');
  assert.equal(await page.locator('#audio-search, .audio-home .directory-toolbar .cmd-search').count(),0,'AUDIO catalog must match PHOTO and DOCUMENTS without an extra inline search field');
  assert.equal(await page.locator('#audio-categories [data-cat]').count(),5,'all plus four useful categories');
  for(const [category,count] of [['format',3],['cut',5],['sound',6],['record',2]]){
    await page.locator('#audio-categories [data-cat="'+category+'"]').click();
    assert.equal(await page.locator('.audio-active-card:visible').count(),count,category+' category count');
  }
  await page.locator('#audio-categories [data-cat="all"]').click();
  assert.equal(await page.locator('.audio-active-card:visible').count(),16,'sixteen active tools');

  // A fast responsive/theme check for the catalogue on every AUDIO change.
  for(const theme of ['light','dark']){
    await page.evaluate(value=>localStorage.setItem('image-tools-theme',value),theme);
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    for(const width of [320,375,768,1280]){
      await page.setViewportSize({width,height:900});
      const scroll=await page.evaluate(()=>document.documentElement.scrollWidth);
      assert.ok(scroll<=width+1,'AUDIO catalog overflows at '+width+'px in '+theme+' theme');
    }
  }

  await page.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller),null,{timeout:15000});
  await page.evaluate(()=>navigator.serviceWorker.ready);
  const state=await page.evaluate(async()=>({controller:Boolean(navigator.serviceWorker.controller),registrations:(await navigator.serviceWorker.getRegistrations()).length}));
  assert.equal(state.controller,true,'offline service worker must control the page');
  assert.equal(state.registrations,1,'only one AUDIO service worker should be registered');
  await context.setOffline(true);
  await page.goto(origin+'/trim/',{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('.subbar').count(),1,'audio workspace must use shared heading');
  assert.equal(await page.locator('.audio-breadcrumb').count(),0,'legacy audio breadcrumb removed');
  assert.equal(await page.locator('.audio-local-note').count(),0,'duplicate local-processing note removed');
  assert.equal(await page.locator('.privacy-bar').count(),1,'shared privacy bar retained');

  assert.match(await page.locator('#tool-title').innerText(),/Обрезка аудио|Trim audio/);
  await page.goto(origin+'/en/speed/',{waitUntil:'domcontentloaded'});
  assert.match(await page.locator('#tool-title').innerText(),/Audio speed/);
  await context.setOffline(false);
  assert.deepEqual(external,[],'AUDIO pages must not contact external origins');
  assert.deepEqual(nonGet,[],'AUDIO pages must not upload user files');
  console.log('AUDIO A7 production browser checks: routes, metadata, offline navigation and privacy passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

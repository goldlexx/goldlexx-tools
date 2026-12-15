import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';
import {audioTools} from '../../src/audio/registry.ts';
import {audioLandings} from '../../src/audio/landings.ts';
import {readMp3Metadata} from '../../src/audio/id3.ts';
const engines={chromium,firefox,webkit};
const name=process.env.AUDIO_BROWSER||'chromium',engine=engines[name];
assert.ok(engine,'Unknown browser');
const dist=resolve('dist-audio');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.xml':'application/xml'};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    const file=resolve(dist,'.'+decodeURIComponent(path)+(path.endsWith('/')?'index.html':''));
    if(!file.startsWith(dist+sep))return res.writeHead(404).end();
    const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(data);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const routes=['/',...audioTools.map(t=>'/'+t.route+'/'),...audioLandings.map(item=>'/'+item.slug+'/')],all=[...routes,...routes.map(r=>'/en'+r)];
assert.equal(audioTools.length,16);assert.equal(audioLandings.length,6);assert.equal(new Set(all).size,46);
function wav(){
  const frames=48000,channels=2,rate=48000,buffer=Buffer.alloc(44+frames*4);
  buffer.write('RIFF',0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(channels,22);buffer.writeUInt32LE(rate,24);buffer.writeUInt32LE(rate*4,28);buffer.writeUInt16LE(4,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(frames*4,40);
  for(let i=0;i<frames;i++){buffer.writeInt16LE(Math.round(10000*Math.sin(i*2*Math.PI*440/rate)),44+i*4);buffer.writeInt16LE(Math.round(7000*Math.sin(i*2*Math.PI*660/rate)),46+i*4);}
  return buffer;
}
let browser;
try{
  browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1280,height:900}});
  const page=await context.newPage(),external=[],uploads=[],errors=[];
  context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  page.on('pageerror',e=>errors.push(String(e)));
  const verify=async route=>{
    const response=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,route);
    assert.equal(await page.locator('html').getAttribute('lang'),route.startsWith('/en/')?'en':'ru',route);
    assert.equal(await page.locator('.site-header').count(),1);
    assert.equal(await page.locator('.site-footer').count(),1);
    assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'index,follow');
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://audio.goldlexx.ru'+route);
    if(route==='/'||route==='/en/')assert.equal(await page.locator('.audio-active-card').count(),16);
    else assert.equal(await page.locator('[data-audio-tool]').count(),1,route);
    const lang=route.startsWith('/en/')?'en':'ru',landing=audioLandings.find(item=>route===(lang==='en'?'/en/':'/')+item.slug+'/');
    if(landing){
      assert.equal(await page.locator('[data-audio-tool]').getAttribute('data-audio-tool'),landing.tool);
      assert.equal(await page.locator('#audio-output-format').inputValue(),landing.output);
      assert.equal(await page.locator('h1').textContent(),landing[lang].title);
      const alternate=(lang==='en'?'/':'/en/')+landing.slug+'/';
      assert.equal(await page.locator('#lang-switch [data-lang-switch="'+(lang==='en'?'ru':'en')+'"]').getAttribute('href'),alternate);
    }
    for(const width of [320,375,768,1280]){
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' overflow at '+width);
    }
  };
  await page.goto(origin+'/',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller),null,{timeout:30000});
  for(const route of all)await verify(route);
  await page.goto(origin+'/',{waitUntil:'networkidle'});
  const before=await page.locator('html').getAttribute('data-theme');
  await page.locator('#theme-toggle').click();
  await page.waitForFunction(t=>document.documentElement.dataset.theme!==t,before);
  for(const route of ['/metadata/','/record/','/convert/','/en/metadata/'])await verify(route);
  await context.setOffline(true);
  for(const route of all){
    const response=await page.goto(origin+route,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,'Offline '+route);
    assert.ok(await page.locator('.site-header').count(),route);
  }
  await page.goto(origin+'/convert/',{waitUntil:'domcontentloaded'});
  await page.locator('#audio-file').setInputFiles({name:'offline.wav',mimeType:'audio/wav',buffer:wav()});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="convert"]').addEventListener('audio:result',e=>window.__audioResult=e.detail));
  await page.locator('#audio-output-format').selectOption('mp3');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const mp3=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioResult.blob.arrayBuffer()))));
  const parsed=await readMp3Metadata(new Blob([mp3],{type:'audio/mpeg'}));
  await page.goto(origin+'/metadata/',{waitUntil:'domcontentloaded'});
  await page.locator('#audio-file').setInputFiles({name:'offline.mp3',mimeType:'audio/mpeg',buffer:mp3});
  await page.waitForFunction(()=>document.querySelector('#audio-metadata-run')?.disabled===false,null,{timeout:30000});
  await page.locator('#audio-meta-title').fill('Offline test');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="metadata"]').addEventListener('audio:metadata-result',e=>window.__metadata=e.detail));
  await page.locator('#audio-metadata-run').click();
  await page.locator('#audio-metadata-result').waitFor({state:'visible'});
  const edited=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__metadata.blob.arrayBuffer()))));
  const tags=await readMp3Metadata(new Blob([edited],{type:'audio/mpeg'}));
  assert.equal(tags.fields.title,'Offline test');
  assert.deepEqual(edited.subarray(tags.audioOffset),mp3.subarray(parsed.audioOffset));
  const download=page.waitForEvent('download');await page.locator('#audio-metadata-download').click();assert.equal((await download).suggestedFilename(),'offline-tags.mp3');
  assert.deepEqual(external,[],'no external network');
  assert.deepEqual(uploads,[],'no uploads');
  assert.deepEqual(errors,[],'no runtime errors');
  console.log('AUDIO A18 '+name+': 46 RU/EN routes, 4 viewport widths, themes, full offline navigation, offline MP3 and ID3 editing passed');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}

import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:4189';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4189','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){try{if((await fetch(origin+'/record/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}
  assert.ok(ready,'preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const context=await browser.newContext({permissions:['microphone'],acceptDownloads:true});
  await context.addInitScript(()=>{
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__streams=[];
    navigator.mediaDevices.getUserMedia=async(...args)=>{const s=await get(...args);window.__streams.push(s);return s;};
  });
  const page=await context.newPage(),external=[],uploads=[];
  page.on('request',r=>{if(new URL(r.url()).origin!==origin)external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  await page.goto(origin+'/record/',{waitUntil:'networkidle'});
  assert.equal(await page.evaluate(()=>window.__streams.length),0,'never request the microphone before user action');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="record"]').addEventListener('audio:record-result',e=>{window.__recorded=e.detail;}));
  await page.locator('#audio-record-start').click();
  await page.locator('#audio-record-stop').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#audio-record-stop').disabled);
  await page.waitForTimeout(1200);
  await page.locator('#audio-record-pause').click();
  const paused=await page.locator('#audio-record-time').textContent();
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('#audio-record-time').textContent(),paused,'pause must freeze timer');
  await page.locator('#audio-record-pause').click();
  await page.waitForTimeout(1200);
  await page.locator('#audio-record-stop').click();
  await page.waitForSelector('#audio-record-result:not([hidden])');
  const result=await page.evaluate(async()=>{
    const r=window.__recorded, ctx=new AudioContext();
    try{
      const data=await ctx.decodeAudioData(await r.blob.arrayBuffer());
      return {mime:r.blob.type,bytes:r.blob.size,name:r.fileName,duration:r.durationSeconds,decoded:data.duration,tracks:window.__streams.flatMap(s=>s.getTracks().map(t=>t.readyState))};
    }finally{await ctx.close();}
  });
  assert.match(result.mime,/^audio\/(webm|ogg|mp4)/);
  assert.ok(result.bytes>1000&&result.duration>=2&&result.duration<3.8);
  assert.ok(result.decoded>1.5&&result.decoded<3.8);
  assert.ok(result.tracks.length&&result.tracks.every(s=>s==='ended'));
  const dl=page.waitForEvent('download');await page.locator('#audio-record-download').click();assert.equal((await dl).suggestedFilename(),result.name);
  await page.locator('#audio-record-start').click();
  await page.waitForFunction(()=>!document.querySelector('#audio-record-stop').disabled);
  await page.waitForTimeout(500);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.equal(await page.evaluate(()=>window.__streams.flatMap(s=>s.getTracks()).every(t=>t.readyState==='ended')),true);
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  await page.goto(origin+'/en/record/',{waitUntil:'networkidle'});
  await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError');};});
  await page.locator('#audio-record-start').click();
  await page.waitForFunction(()=>document.querySelector('#audio-status').dataset.state==='error');
  assert.match(await page.locator('#audio-status').textContent(),/Microphone access denied/);
  assert.equal(await page.locator('#audio-record-start').isDisabled(),false);
  assert.equal(await page.locator('#audio-record-result').isVisible(),false);
  console.log('AUDIO A16 recorder: permission, real media encoding, pause/resume, download, track cleanup and privacy passed');
}finally{await browser?.close();server.kill('SIGTERM');}

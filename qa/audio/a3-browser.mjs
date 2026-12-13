import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

function makeWav({rate,channels,seconds,left,right=left}) {
  const frames=rate*seconds,dataBytes=frames*channels*2;
  const out=Buffer.alloc(44+dataBytes);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*channels*2,28);
  out.writeUInt16LE(channels*2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(dataBytes,40);
  for(let i=0;i<frames;i++){
    out.writeInt16LE(Math.round(left*32767),44+i*channels*2);
    if(channels===2)out.writeInt16LE(Math.round(right*32767),46+i*channels*2);
  }
  return out;
}
function dataChunk(bytes) {
  let offset=12;
  while(offset+8<=bytes.length){
    const id=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4);
    if(id==='data')return bytes.subarray(offset+8,offset+8+size);
    offset+=8+size+(size&1);
  }
  throw new Error('WAV data chunk not found');
}
function meanChannel(pcm,frameStart,frameEnd,channel) {
  let sum=0,count=0;
  for(let frame=frameStart;frame<frameEnd;frame++){
    sum+=pcm.readInt16LE((frame*2+channel)*2)/32768;count++;
  }
  return sum/count;
}
const origin='http://127.0.0.1:4175';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4175','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/merge/');if(response.ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)throw new Error('Vite preview exited before starting');
    await sleep(250);
  }
  assert.ok(ready,'Vite preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage();
  const external=[],nonGet=[];
  page.on('request',request=>{
    if(new URL(request.url()).origin!==origin)external.push(request.url());
    if(request.method()!=='GET'&&request.method()!=='HEAD')nonGet.push({url:request.url(),method:request.method()});
  });
  await page.goto(origin+'/merge/',{waitUntil:'networkidle'});
  const first=makeWav({rate:44100,channels:1,seconds:1,left:0.25});
  const second=makeWav({rate:48000,channels:2,seconds:1,left:-0.5,right:0.5});
  await page.locator('#audio-files').setInputFiles([
    {name:'first-mono-44100.wav',mimeType:'audio/wav',buffer:first},
    {name:'second-stereo-48000.wav',mimeType:'audio/wav',buffer:second},
  ]);
  await page.waitForFunction(()=>document.querySelector('#audio-merge-run')?.disabled===false,null,{timeout:60000});
  assert.equal(await page.locator('#audio-merge-list .audio-merge-item').count(),2);
  await page.locator('#audio-merge-list .audio-merge-item').first().getByRole('button',{name:/Move down|Переместить вниз/}).click();
  const order=await page.locator('#audio-merge-list .audio-merge-item strong').allTextContents();
  assert.deepEqual(order,['second-stereo-48000.wav','first-mono-44100.wav'],'file order controls must update the merge order');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="merge"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-merge-run').click();
  await page.waitForSelector('#audio-merge-result:not([hidden])',{timeout:90000});
  await page.evaluate(() => {
    window.__audioDownload = null;
    HTMLAnchorElement.prototype.click = function() {
      window.__audioDownload = { href: this.href, fileName: this.download };
    };
  });
  await page.locator('#audio-merge-download').click();
  const download=await page.evaluate(()=>window.__audioDownload);
  assert.equal(download.fileName,'second-stereo-48000-merged.wav');
  const previewSrc=await page.locator('#audio-merge-preview').getAttribute('src');
  assert.equal(download.href,previewSrc,'download button must use the generated merged result');
  const outputInfo=await page.evaluate(async()=>({type:window.__audioBlob.type,bytes:Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))}));
  assert.equal(outputInfo.type,'audio/wav');
  const output=Buffer.from(outputInfo.bytes),pcm=dataChunk(output);
  assert.equal(output.toString('ascii',0,4),'RIFF');
  assert.equal(output.toString('ascii',8,12),'WAVE');
  assert.equal(output.readUInt16LE(22),2);
  assert.equal(output.readUInt32LE(24),48000);
  assert.equal(output.readUInt16LE(34),16);
  assert.equal(pcm.length,48000*2*2*2,'two one-second clips must produce two seconds of 48 kHz stereo PCM');
  assert.ok(Math.abs(meanChannel(pcm,12000,36000,0)-(-0.5))<0.015,'first clip left channel must be preserved in the selected order');
  assert.ok(Math.abs(meanChannel(pcm,12000,36000,1)-0.5)<0.015,'first clip right channel must be preserved');
  assert.ok(Math.abs(meanChannel(pcm,60000,84000,0)-0.25)<0.015,'mono source must be upmixed and appended second');
  assert.ok(Math.abs(meanChannel(pcm,60000,84000,1)-0.25)<0.015,'mono source must be duplicated to stereo');
  assert.deepEqual(external,[],'audio processing must not call external origins');
  assert.deepEqual(nonGet,[],'audio files must never be uploaded');
  console.log('AUDIO A3 Chromium merge Worker test passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

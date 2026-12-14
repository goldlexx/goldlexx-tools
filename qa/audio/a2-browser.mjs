import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

function dataChunk(bytes) {
  let offset=12;
  while(offset+8<=bytes.length){
    const id=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4);
    if(id==='data')return bytes.subarray(offset+8,offset+8+size);
    offset+=8+size+(size&1);
  }
  throw new Error('WAV data chunk not found');
}
function makeWav(seconds=2) {
  const rate=48000,channels=2,frames=rate*seconds,dataBytes=frames*channels*2;
  const out=Buffer.alloc(44+dataBytes);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*channels*2,28);
  out.writeUInt16LE(channels*2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(dataBytes,40);
  for(let i=0;i<frames;i++){
    const value=Math.round(Math.sin(2*Math.PI*440*i/rate)*9000);
    out.writeInt16LE(value,44+i*4);out.writeInt16LE(Math.round(value*.7),46+i*4);
  }
  return out;
}
const origin='http://127.0.0.1:4174';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4174','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/trim/');if(response.ok){ready=true;break;}}catch{}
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
  await page.goto(origin+'/trim/',{waitUntil:'networkidle'});
  const input=makeWav();
  await page.locator('#audio-file').setInputFiles({name:'a2-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-trim-run')?.disabled===false,null,{timeout:30000});
  assert.equal(await page.locator('#audio-trim-end').inputValue(),'2');
  await page.locator('#audio-trim-start').fill('0.25');
  await page.locator('#audio-trim-end').fill('0.75');
  assert.equal(await page.locator('#audio-trim-run').isDisabled(),false);
  await page.evaluate(()=>document.querySelector('[data-audio-tool="trim"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-trim-run').click();
  await page.waitForSelector('#audio-trim-result:not([hidden])',{timeout:60000});
  await page.evaluate(() => {
    window.__audioDownload = null;
    HTMLAnchorElement.prototype.click = function() {
      window.__audioDownload = { href: this.href, fileName: this.download };
    };
  });
  await page.locator('#audio-trim-download').click();
  const download=await page.evaluate(() => window.__audioDownload);
  assert.equal(download.fileName,'a2-fixture-trimmed.wav');
  const previewSrc=await page.locator('#audio-trim-preview').getAttribute('src');
  assert.equal(download.href,previewSrc,'download button must use the generated trim result');
  const outputInfo=await page.evaluate(async()=>({type:window.__audioBlob.type,bytes:Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))}));
  assert.equal(outputInfo.type,'audio/wav');
  const output=Buffer.from(outputInfo.bytes);
  const startFrame=12_000,endFrame=36_000,channels=2,rate=48_000;
  assert.equal(output.toString('ascii',0,4),'RIFF');
  assert.equal(output.toString('ascii',8,12),'WAVE');
  assert.equal(output.readUInt16LE(22),channels);
  assert.equal(output.readUInt32LE(24),rate);
  assert.equal(output.readUInt16LE(34),16);
  assert.equal(dataChunk(output).length,(endFrame-startFrame)*channels*2);
  assert.deepEqual(dataChunk(output),dataChunk(input).subarray(startFrame*channels*2,endFrame*channels*2),'trimmed PCM must match the exact selected source frames');
  await page.locator('#audio-fade-in').fill('0.4');
  await page.locator('#audio-fade-out').fill('0.4');
  assert.equal(await page.locator('#audio-trim-run').isDisabled(),true);
  await page.locator('#audio-fade-in').fill('0.1');
  await page.locator('#audio-fade-out').fill('0.1');
  assert.equal(await page.locator('#audio-trim-run').isDisabled(),false);
  await page.locator('#audio-trim-run').click();
  await page.waitForSelector('#audio-trim-result:not([hidden])',{timeout:60000});
  const faded=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  const wet=dataChunk(faded),dry=dataChunk(output);
  assert.equal(wet.length,dry.length);
  for(let i=0;i<24000;i++){
    const gain=Math.min(1,i/4799,(23999-i)/4799);
    for(let ch=0;ch<2;ch++)assert.ok(Math.abs(wet.readInt16LE(i*4+ch*2)-dry.readInt16LE(i*4+ch*2)*gain)<2);
  }
  await page.goto(origin+'/ringtone/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'ringtone-fixture.wav',mimeType:'audio/wav',buffer:makeWav(35)});
  await page.waitForFunction(()=>document.querySelector('#audio-trim-run')?.disabled===false,null,{timeout:30000});
  assert.equal(await page.locator('#audio-trim-end').inputValue(),'30');
  assert.equal(await page.locator('#audio-fade-in').inputValue(),'0.25');
  await page.locator('#audio-trim-end').fill('31');
  assert.equal(await page.locator('#audio-trim-run').isDisabled(),true);
  await page.locator('#audio-trim-end').fill('2');
  await page.locator('#audio-trim-start').fill('1');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="ringtone"]').addEventListener('audio:result',event=>{window.__ringtoneBlob=event.detail.blob;}));
  await page.locator('#audio-trim-run').click();
  await page.waitForSelector('#audio-trim-result:not([hidden])',{timeout:60000});
  const ring=await page.evaluate(async()=>{
    const blob=window.__ringtoneBlob, context=new AudioContext();
    try{
      const data=await context.decodeAudioData(await blob.arrayBuffer());
      const samples=data.getChannelData(0),rate=data.sampleRate;
      const rms=(a,b)=>{let energy=0;for(let i=Math.round(rate*a);i<Math.round(rate*b);i++)energy+=samples[i]**2;return Math.sqrt(energy/(rate*(b-a)));};
      return {type:blob.type,duration:data.duration,channels:data.numberOfChannels,early:rms(.02,.07),mid:rms(.4,.6),late:rms(.93,.98)};
    }finally{await context.close();}
  });
  assert.equal(ring.type,'audio/mpeg');
  assert.ok(Math.abs(ring.duration-1)<.15);
  assert.equal(ring.channels,2);
  assert.ok(ring.mid>.05 && ring.early<ring.mid*.5 && ring.late<ring.mid*.6,'ringtone has audible content and faded edges');
  const ringtoneDownload=page.waitForEvent('download');
  await page.locator('#audio-trim-download').click();
  assert.equal((await ringtoneDownload).suggestedFilename(),'ringtone-fixture-ringtone.mp3');
  await page.goto(origin+'/split/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'split-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-split-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="split"]').addEventListener('audio:split-result',event=>{window.__splitParts=event.detail;}));
  await page.locator('#audio-split-mode').selectOption('duration');
  await page.locator('#audio-split-value').fill('0.75');
  await page.locator('#audio-split-run').click();
  await page.waitForSelector('#audio-split-result:not([hidden])',{timeout:60000});
  const parts=await page.evaluate(async()=>Promise.all(window.__splitParts.map(async p=>({name:p.name,bytes:Array.from(new Uint8Array(await p.blob.arrayBuffer()))}))));
  assert.equal(parts.length,3);
  assert.deepEqual(parts.map(p=>p.name),['split-fixture-part-01.wav','split-fixture-part-02.wav','split-fixture-part-03.wav']);
  const chunks=parts.map(p=>dataChunk(Buffer.from(p.bytes)));
  assert.deepEqual(chunks.map(x=>x.length),[144000,144000,96000]);
  assert.deepEqual(Buffer.concat(chunks),dataChunk(input),'split must preserve all PCM samples without gaps or overlaps');
  assert.equal(await page.locator('#audio-split-list a[download]').count(),3);
  const zipPromise=page.waitForEvent('download');
  await page.locator('#audio-split-zip').click();
  const zip=await zipPromise;
  assert.equal(zip.suggestedFilename(),'split-fixture-parts.zip');
  const zb=await readFile(await zip.path());
  let offset=0;
  for(let i=0;i<parts.length;i++){
    assert.equal(zb.readUInt32LE(offset),0x04034b50);
    const size=zb.readUInt32LE(offset+18),nl=zb.readUInt16LE(offset+26),extra=zb.readUInt16LE(offset+28);
    assert.equal(zb.toString('utf8',offset+30,offset+30+nl),parts[i].name);
    const start=offset+30+nl+extra;
    assert.deepEqual(zb.subarray(start,start+size),Buffer.from(parts[i].bytes));
    offset=start+size;
  }
  assert.equal(zb.readUInt32LE(offset),0x02014b50);
  await page.locator('#audio-split-mode').selectOption('count');
  await page.locator('#audio-split-value').fill('2');
  await page.locator('#audio-split-run').click();
  await page.waitForSelector('#audio-split-result:not([hidden])',{timeout:60000});
  assert.equal(await page.locator('#audio-split-list a[download]').count(),2);
  assert.deepEqual(external,[],'audio processing must not call external origins');
  assert.deepEqual(nonGet,[],'audio files must never be uploaded');
  console.log('AUDIO A2 Chromium trim Worker test passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

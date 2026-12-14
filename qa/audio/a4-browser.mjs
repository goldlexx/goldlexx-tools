import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
function makeWav(amplitude,frequency=440) {
  const rate=48000,channels=2,frames=rate,dataBytes=frames*channels*2;
  const out=Buffer.alloc(44+dataBytes);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*channels*2,28);
  out.writeUInt16LE(channels*2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(dataBytes,40);
  for(let i=0;i<frames;i++){
    const value=Math.round(Math.sin(2*Math.PI*frequency*i/rate)*amplitude*32767);
    out.writeInt16LE(value,44+i*4);out.writeInt16LE(value,46+i*4);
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
function peak(pcm) {
  let max=0;
  for(let i=0;i+1<pcm.length;i+=2)max=Math.max(max,Math.abs(pcm.readInt16LE(i))/32768);
  return max;
}
const origin='http://127.0.0.1:4176';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4176','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/volume/');if(response.ok){ready=true;break;}}catch{}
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
  await page.goto(origin+'/volume/',{waitUntil:'networkidle'});
  const hot=makeWav(0.8);
  await page.locator('#audio-file').setInputFiles({name:'a4-hot.wav',mimeType:'audio/wav',buffer:hot});
  await page.waitForFunction(()=>document.querySelector('#audio-volume-run')?.disabled===false,null,{timeout:30000});
  await page.locator('#audio-volume-gain').fill('12');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="volume"]').addEventListener('audio:result',event=>{window.__volumeResult=event.detail;}));
  await page.locator('#audio-volume-run').click();
  await page.waitForSelector('#audio-volume-result:not([hidden])',{timeout:90000});
  const protectedInfo=await page.evaluate(()=>window.__volumeResult);
  assert.ok(protectedInfo.appliedGainDb<12,'clip protection must reduce unsafe gain');
  assert.ok(protectedInfo.clippingPrevented,'clip protection must report the prevented overload');
  let blobInfo=await page.evaluate(async()=>({type:window.__volumeResult.blob.type,bytes:Array.from(new Uint8Array(await window.__volumeResult.blob.arrayBuffer()))}));
  assert.equal(blobInfo.type,'audio/wav');
  let output=Buffer.from(blobInfo.bytes),pcm=dataChunk(output);
  assert.ok(peak(pcm)<=0.990,'protected PCM peak must stay below -0.1 dBFS with quantization margin');
  assert.equal(output.readUInt32LE(24),48000);
  assert.equal(output.readUInt16LE(22),2);
  assert.match(await page.locator('#audio-volume-result-details').textContent(),/клиппинг|clipping/i);

  const quiet=makeWav(0.25,660);
  await page.locator('#audio-file').setInputFiles({name:'a4-quiet.wav',mimeType:'audio/wav',buffer:quiet});
  await page.waitForFunction(()=>document.querySelector('#audio-volume-run')?.disabled===false,null,{timeout:30000});
  await page.locator('#audio-volume-mode-normalize').check();
  await page.locator('#audio-volume-target').fill('-6');
  await page.locator('#audio-volume-run').click();
  await page.waitForSelector('#audio-volume-result:not([hidden])',{timeout:90000});
  const normalizedInfo=await page.evaluate(()=>window.__volumeResult);
  assert.ok(Math.abs(normalizedInfo.outputPeakDb-(-6))<0.03,'peak normalization must reach the requested target');
  blobInfo=await page.evaluate(async()=>({type:window.__volumeResult.blob.type,bytes:Array.from(new Uint8Array(await window.__volumeResult.blob.arrayBuffer()))}));
  output=Buffer.from(blobInfo.bytes);pcm=dataChunk(output);
  assert.ok(Math.abs(20*Math.log10(peak(pcm))-(-6))<0.05,'normalized PCM peak must match the requested dBFS target');
  assert.deepEqual(external,[],'audio processing must not call external origins');
  assert.deepEqual(nonGet,[],'audio files must never be uploaded');
  console.log('AUDIO A4 Chromium volume Worker test passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
const rate=48000,frequency=440,frames=rate;
function makeWav(){
  const channels=1,dataBytes=frames*2,out=Buffer.alloc(44+dataBytes);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
  out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(channels,22);
  out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*2,28);out.writeUInt16LE(2,32);
  out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(dataBytes,40);
  for(let frame=0;frame<frames;frame++)out.writeInt16LE(Math.round(Math.sin(2*Math.PI*frequency*frame/rate)*20000),44+frame*2);
  return out;
}
function pcmFromWav(bytes){
  let offset=12;
  while(offset+8<=bytes.length){
    const id=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4);
    if(id==='data'){
      const pcm=new Float32Array(Math.floor(size/2));
      for(let i=0;i<pcm.length;i++)pcm[i]=bytes.readInt16LE(offset+8+i*2)/32768;
      return {pcm,rate:bytes.readUInt32LE(24),channels:bytes.readUInt16LE(22)};
    }
    offset+=8+size+(size&1);
  }
  throw new Error('WAV data chunk missing');
}
function estimateFrequency(data,sampleRate){
  const start=Math.floor(sampleRate*.1),end=Math.min(data.length,Math.floor(sampleRate*.9));
  let crossings=0;
  for(let i=start+1;i<end;i++)if(data[i-1]<=0&&data[i]>0)crossings++;
  return crossings*sampleRate/(end-start);
}
const origin='http://127.0.0.1:4177';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4177','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/speed/');if(response.ok){ready=true;break;}}catch{}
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
  await page.goto(origin+'/speed/',{waitUntil:'networkidle'});
  const wav=makeWav();
  await page.locator('#audio-file').setInputFiles({name:'a5-tone.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#audio-speed-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="speed"]').addEventListener('audio:speed-result',event=>{window.__speedResult=event.detail;}));
  for(const speed of ['0.75','1.5']){
    await page.locator('#audio-speed-value').fill(speed);
    await page.locator('#audio-speed-run').click();
    await page.waitForFunction(()=>document.querySelector('#audio-speed-result')?.hidden===false,null,{timeout:90000});
    const result=await page.evaluate(()=>window.__speedResult);
    const blob=await page.evaluate(async()=>Array.from(new Uint8Array(await window.__speedResult.blob.arrayBuffer())));
    const parsed=pcmFromWav(Buffer.from(blob));
    const expected=1/Number(speed);
    assert.ok(Math.abs(result.durationSeconds-expected)<0.035,'duration must match '+speed+'x playback');
    assert.ok(Math.abs(estimateFrequency(parsed.pcm,parsed.rate)-frequency)<5,'pitch must remain 440 Hz at '+speed+'x');
    assert.equal(parsed.rate,rate);
    assert.equal(parsed.channels,1);
    assert.equal(result.speed,Number(speed));
    if(speed==='0.75'){
      await page.locator('#audio-speed-run').waitFor({state:'visible'});
      await page.locator('#audio-file').setInputFiles({name:'a5-tone-again.wav',mimeType:'audio/wav',buffer:wav});
      await page.waitForFunction(()=>document.querySelector('#audio-speed-run')?.disabled===false,null,{timeout:30000});
    }
  }
  assert.deepEqual(external,[],'audio processing must not call external origins');
  assert.deepEqual(nonGet,[],'audio files must never be uploaded');
  console.log('AUDIO A5 Chromium WSOLA browser checks passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

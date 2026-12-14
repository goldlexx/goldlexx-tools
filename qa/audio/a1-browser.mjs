import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
function makeWav() {
  const rate=48000, channels=2, frames=rate, dataBytes=frames*channels*2;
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
const origin='http://127.0.0.1:4173';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
try{
  let ready=false;
  for(let i=0;i<80;i++){
    try{const response=await fetch(origin+'/convert/');if(response.ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)throw new Error('Vite preview exited before starting');
    await sleep(250);
  }
  assert.ok(ready,'Vite preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({acceptDownloads:true});
  const external=[],nonGet=[];
  page.on('request',request=>{
    if(new URL(request.url()).origin!==origin)external.push(request.url());
    if(request.method()!=='GET'&&request.method()!=='HEAD')nonGet.push({url:request.url(),method:request.method()});
  });
  await page.goto(origin+'/convert/',{waitUntil:'networkidle'});
  const input=makeWav();
  await page.locator('#audio-file').setInputFiles({name:'a1-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  assert.match(await page.locator('#audio-info-codec').textContent(),/pcm|wave/i);
  await page.evaluate(() => document.querySelector('[data-audio-tool="convert"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  await page.evaluate(() => {
    window.__audioDownload = null;
    HTMLAnchorElement.prototype.click = function() {
      window.__audioDownload = { href: this.href, fileName: this.download };
    };
  });
  await page.locator('#audio-download').click();
  const download=await page.evaluate(() => window.__audioDownload);
  assert.equal(download.fileName,'a1-fixture.wav');
  const outputInfo=await page.evaluate(async()=>({type:window.__audioBlob.type,bytes:Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))}));
  assert.equal(outputInfo.type,'audio/wav');
  const outputBytes=outputInfo.bytes;
  const output=Buffer.from(outputBytes);
  const previewInfo=await page.locator('#audio-preview').evaluate(audio=>({src:audio.src,duration:audio.duration,readyState:audio.readyState}));
  assert.equal(download.href,previewInfo.src,'download must use the generated result');
  assert.ok(previewInfo.src.startsWith('blob:'));
  assert.equal(output.toString('ascii',0,4),'RIFF');
  assert.equal(output.toString('ascii',8,12),'WAVE');
  assert.equal(output.readUInt16LE(22),2);
  assert.equal(output.readUInt32LE(24),48000);
  assert.equal(output.readUInt16LE(34),16);
  assert.deepEqual(dataChunk(output),dataChunk(input),'WAV PCM samples must survive the round trip exactly');
  await page.locator('#audio-output-format').selectOption('opus');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const opus=await page.evaluate(async()=>({type:window.__audioBlob.type,bytes:Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))}));
  assert.equal(opus.type,'audio/ogg');
  const ogg=Buffer.from(opus.bytes);
  assert.equal(ogg.toString('ascii',0,4),'OggS');
  assert.ok(ogg.includes(Buffer.from('OpusHead')));
  assert.ok(ogg.length<input.length,'Opus should reduce the WAV fixture size');
  await page.locator('#audio-download').click();
  assert.equal((await page.evaluate(()=>window.__audioDownload)).fileName,'a1-fixture.ogg');
  await page.locator('#audio-output-format').selectOption('mp3');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const mp3=await page.evaluate(async()=>{
    const blob=window.__audioBlob;
    const context=new AudioContext();
    try {
      const decoded=await context.decodeAudioData(await blob.arrayBuffer());
      return {type:blob.type,size:blob.size,duration:decoded.duration,channels:decoded.numberOfChannels};
    } finally {await context.close();}
  });
  assert.equal(mp3.type,'audio/mpeg');
  assert.ok(mp3.size>1000&&mp3.size<input.length);
  assert.ok(Math.abs(mp3.duration-1)<.15,'MP3 must decode with the expected duration');
  assert.equal(mp3.channels,2);
  await page.locator('#audio-download').click();
  assert.equal((await page.evaluate(()=>window.__audioDownload)).fileName,'a1-fixture.mp3');
  await page.locator('#audio-output-format').selectOption('flac');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const flac=await page.evaluate(async()=>{
    const blob=window.__audioBlob,ctx=new AudioContext({sampleRate:48000});
    try{
      const data=await ctx.decodeAudioData(await blob.arrayBuffer());
      const samples=[];
      for(let frame=0;frame<data.length;frame++)for(let ch=0;ch<data.numberOfChannels;ch++)samples.push(Math.round(data.getChannelData(ch)[frame]*32768));
      return {type:blob.type,magic:new TextDecoder().decode((await blob.arrayBuffer()).slice(0,4)),size:blob.size,frames:data.length,channels:data.numberOfChannels,samples};
    }finally{await ctx.close();}
  });
  assert.equal(flac.type,'audio/flac');assert.equal(flac.magic,'fLaC');assert.equal(flac.frames,48000);assert.equal(flac.channels,2);
  assert.ok(flac.size<input.length,'FLAC compresses the sine fixture without loss');
  const pcm=dataChunk(input);for(let i=0;i<flac.samples.length;i++)assert.ok(Math.abs(flac.samples[i]-pcm.readInt16LE(i*2))<=1,'FLAC PCM mismatch at '+i);
  await page.locator('#audio-download').click();
  assert.equal((await page.evaluate(()=>window.__audioDownload)).fileName,'a1-fixture.flac');
  await page.goto(origin+'/compress/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'compression-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="compress"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-bitrate').selectOption('64');
  await page.locator('#audio-target-size').fill('32');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const compressed=await page.evaluate(async()=>({size:window.__audioBlob.size,type:window.__audioBlob.type,magic:new TextDecoder().decode((await window.__audioBlob.arrayBuffer()).slice(0,4))}));
  assert.equal(compressed.type,'audio/ogg');
  assert.equal(compressed.magic,'OggS');
  assert.ok(compressed.size<input.length);
  assert.match(await page.locator('#audio-result-details').textContent(),/Уменьшение:.*Целевой размер достигнут/);
  assert.ok(compressed.size<=32*1024);
  await page.locator('#audio-target-size').fill('1');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const actual=await page.evaluate(()=>window.__audioBlob.size);
  assert.match(await page.locator('#audio-result-details').textContent(),actual<=1024?/Целевой размер достигнут/:/Целевой размер не достигнут/);
  await page.locator('#audio-output-format').selectOption('mp3');
  await page.locator('#audio-target-size').fill('');
  await page.locator('#audio-bitrate').selectOption('64');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const mp3Compressed=await page.evaluate(()=>({type:window.__audioBlob.type,size:window.__audioBlob.size}));
  assert.equal(mp3Compressed.type,'audio/mpeg');
  assert.ok(mp3Compressed.size>1000&&mp3Compressed.size<mp3.size);
  await page.goto(origin+'/reverse/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'reverse-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="reverse"]').addEventListener('audio:result',e=>{window.__audioBlob=e.detail.blob;}));
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const reversed=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  const originalPcm=dataChunk(input),reversedPcm=dataChunk(reversed);
  assert.equal(reversedPcm.length,originalPcm.length);
  for(let offset=0;offset<originalPcm.length;offset+=4)assert.deepEqual(reversedPcm.subarray(offset,offset+4),originalPcm.subarray(originalPcm.length-offset-4,originalPcm.length-offset));
  const reverseDownload=page.waitForEvent('download');
  await page.locator('#audio-download').click();
  assert.equal((await reverseDownload).suggestedFilename(),'reverse-fixture-reversed.wav');
  await page.goto(origin+'/silence/',{waitUntil:'networkidle'});
  const quiet=Buffer.from(input);dataChunk(quiet).fill(0,12000*4,36000*4);
  await page.locator('#audio-file').setInputFiles({name:'silence-fixture.wav',mimeType:'audio/wav',buffer:quiet});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="silence"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-silence-threshold').fill('-40');
  await page.locator('#audio-silence-duration').fill('0.5');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const cleaned=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  const original=dataChunk(quiet);
  assert.deepEqual(dataChunk(cleaned),Buffer.concat([original.subarray(0,14400*4),original.subarray(33600*4)]),'quiet pause is shortened, loud PCM and boundary padding remain exact');
  assert.match(await page.locator('#audio-result-details').textContent(),/Удалено: 0\.40 сек/);
  await page.locator('#audio-silence-duration').fill('1');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const unchanged=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  assert.deepEqual(dataChunk(unchanged),original,'a pause below minimum duration is not removed');
  await page.goto(origin+'/denoise/',{waitUntil:'networkidle'});
  const noisy=Buffer.from(input);let seed=123456;
  for(let i=0;i<dataChunk(noisy).length;i+=2){seed=(Math.imul(seed,1664525)+1013904223)>>>0;dataChunk(noisy).writeInt16LE(Math.round((seed/4294967296-.5)*1400),i);}
  await page.locator('#audio-file').setInputFiles({name:'noise-fixture.wav',mimeType:'audio/wav',buffer:noisy});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="denoise"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-denoise-strength').fill('0');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const dry=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  assert.deepEqual(dataChunk(dry),dataChunk(noisy),'0% denoising must preserve the original PCM');
  await page.locator('#audio-denoise-strength').fill('100');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const wet=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  assert.equal(dataChunk(wet).length,dataChunk(noisy).length,'denoising must preserve exact sample count');
  assert.equal(wet.readUInt16LE(22),2);
  assert.equal(wet.readUInt32LE(24),48000);
  const energy=buffer=>{const data=dataChunk(buffer);let sum=0;for(let i=48000;i<data.length;i+=2)sum+=data.readInt16LE(i)**2;return sum;};
  assert.ok(energy(wet)<energy(noisy)*.8,'RNNoise should reduce stationary test noise energy');
  const noiseDownload=page.waitForEvent('download');
  await page.locator('#audio-download').click();
  assert.equal((await noiseDownload).suggestedFilename(),'noise-fixture-denoised.wav');
  await page.goto(origin+'/equalizer/',{waitUntil:'networkidle'});
  const bassFixture=Buffer.from(input);const bassData=dataChunk(bassFixture);
  for(let i=0;i<bassData.length/4;i++){bassData.writeInt16LE(Math.round(1800*Math.sin(2*Math.PI*80*i/48000)),i*4);bassData.writeInt16LE(0,i*4+2);}
  await page.locator('#audio-file').setInputFiles({name:'eq-fixture.wav',mimeType:'audio/wav',buffer:bassFixture});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="equalizer"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const eqDry=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  assert.deepEqual(dataChunk(eqDry),bassData);
  await page.locator('#audio-eq-preset').selectOption('bass');
  assert.equal(await page.locator('#audio-eq-0').inputValue(),'8');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const eqWet=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  const eqData=dataChunk(eqWet);
  assert.equal(eqData.length,bassData.length);
  let dryPower=0,wetPower=0;
  for(let i=96000;i<eqData.length;i+=4){dryPower+=bassData.readInt16LE(i)**2;wetPower+=eqData.readInt16LE(i)**2;assert.equal(eqData.readInt16LE(i+2),0);}
  assert.ok(wetPower/dryPower>4,'bass preset should materially boost the 80 Hz band');
  await page.locator('#audio-eq-0').fill('-6');
  assert.equal(await page.locator('#audio-eq-preset').inputValue(),'custom');
  assert.equal(await page.locator('#audio-result').isVisible(),false,'changed EQ must invalidate the previous download');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const eqDownload=page.waitForEvent('download');
  await page.locator('#audio-download').click();
  assert.equal((await eqDownload).suggestedFilename(),'eq-fixture-equalized.wav');
  await page.goto(origin+'/pitch/',{waitUntil:'networkidle'});
  await page.locator('#audio-file').setInputFiles({name:'pitch-fixture.wav',mimeType:'audio/wav',buffer:input});
  await page.waitForFunction(()=>document.querySelector('#audio-convert-run')?.disabled===false,null,{timeout:30000});
  await page.evaluate(()=>document.querySelector('[data-audio-tool="pitch"]').addEventListener('audio:result',event=>{window.__audioBlob=event.detail.blob;}));
  await page.locator('#audio-pitch-value').fill('12');
  await page.locator('#audio-convert-run').click();
  await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
  const pitchWav=Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__audioBlob.arrayBuffer()))));
  const pitchData=dataChunk(pitchWav);
  assert.equal(pitchData.length,dataChunk(input).length,'pitch shift must preserve frame count');
  assert.equal(pitchWav.readUInt16LE(22),2);
  assert.equal(pitchWav.readUInt32LE(24),48000);
  let pitchCrossings=0;
  for(let i=48004;i<144000;i+=4)if(pitchData.readInt16LE(i-4)<=0&&pitchData.readInt16LE(i)>0)pitchCrossings++;
  assert.ok(Math.abs(pitchCrossings*2-880)<44,'pitch shift must raise A4 by an octave');
  const pitchDownload=page.waitForEvent('download');
  await page.locator('#audio-download').click();
  assert.equal((await pitchDownload).suggestedFilename(),'pitch-fixture-pitch-12st.wav');
  assert.deepEqual(external,[],'audio processing must not call external origins');
  assert.deepEqual(nonGet,[],'audio files must never be uploaded');
  console.log('AUDIO A1 Chromium end-to-end WAV Worker test passed');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}

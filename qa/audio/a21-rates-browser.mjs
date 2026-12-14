import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium,firefox,webkit} from 'playwright';
import {pcmSampleRates} from '../../src/audio/limits.ts';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=String(socket.address().port);await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
function wave(rate,channels){
  const frames=rate,bytes=frames*channels*2,buf=Buffer.alloc(44+bytes);
  buf.write('RIFF',0);buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(channels,22);buf.writeUInt32LE(rate,24);
  buf.writeUInt32LE(rate*channels*2,28);buf.writeUInt16LE(channels*2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(bytes,40);
  for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++)buf.writeInt16LE(Math.round(10000*Math.sin(i*2*Math.PI*(ch?660:440)/rate)),44+(i*channels+ch)*2);
  return buf;
}
function dataChunk(bytes){
  for(let o=12;o+8<=bytes.length;){const n=bytes.readUInt32LE(o+4);if(bytes.toString('ascii',o,o+4)==='data')return bytes.subarray(o+8,o+8+n);o+=8+n+(n&1);}
  throw Error('missing data chunk');
}
let browser;
try{
  let ready=false;for(let i=0;i<120;i++){try{if((await fetch(origin+'/convert/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}assert.ok(ready,log);
  const name=process.env.AUDIO_BROWSER||'chromium',engine={chromium,firefox,webkit}[name];
  browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
  const context=await browser.newContext(),page=await context.newPage(),external=[],uploads=[];
  context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  async function open(route){
    await page.goto(origin+'/'+route+'/',{waitUntil:'networkidle'});
    await page.evaluate(()=>document.querySelector('[data-audio-tool]').addEventListener('audio:result',e=>window.__result=e.detail));
  }
  async function select(rate,channels,run){
    const buffer=wave(rate,channels);
    await page.locator('#audio-file').setInputFiles({name:'pcm-'+rate+'-'+channels+'.wav',mimeType:'audio/wav',buffer});
    await page.waitForFunction(s=>!document.querySelector(s).disabled||document.querySelector('#audio-status').dataset.state==='error',run,{timeout:30000});
    assert.equal(await page.locator(run).isDisabled(),false,await page.locator('#audio-status').textContent());
    return buffer;
  }
  async function result(run,panel){
    await page.locator(run).click();
    await page.waitForFunction(s=>!document.querySelector(s).hidden||document.querySelector('#audio-status').dataset.state==='error',panel,{timeout:60000});
    assert.equal(await page.locator('#audio-status').getAttribute('data-state'),'info',await page.locator('#audio-status').textContent());
    return Buffer.from(await page.evaluate(async()=>Array.from(new Uint8Array(await window.__result.blob.arrayBuffer()))));
  }
  await open('convert');
  for(const rate of pcmSampleRates)for(const channels of [1,2]){
    const input=await select(rate,channels,'#audio-convert-run');
    const output=await result('#audio-convert-run','#audio-result');
    assert.equal(output.readUInt32LE(24),rate);assert.equal(output.readUInt16LE(22),channels);
    assert.deepEqual(dataChunk(output),dataChunk(input),'PCM must survive '+rate+' Hz / '+channels+' ch');
  }
  for(const rate of [8000,16000,32000,88200,96000]){
    await select(rate,1,'#audio-convert-run');
    for(const format of ['mp3','m4a','opus']){
      await page.locator('#audio-output-format').selectOption(format);
      const output=await result('#audio-convert-run','#audio-result');
      const info=await page.evaluate(async()=>{
        const ctx=new AudioContext({sampleRate:48000});
        try{const b=await ctx.decodeAudioData(await window.__result.blob.arrayBuffer());return {duration:b.duration,channels:b.numberOfChannels};}finally{await ctx.close();}
      });
      assert.equal(info.channels,1);assert.ok(Math.abs(info.duration-1)<.15,format+' duration '+rate);
      assert.ok(output.length>1000);
      assert.match(await page.locator('#audio-result-details').textContent(),/48000 Hz/);
    }
    await page.locator('#audio-output-format').selectOption('wav');
  }
  await open('trim');
  for(const rate of [8000,16000,22050,24000,32000,96000]){
    const input=await select(rate,1,'#audio-trim-run');
    await page.locator('#audio-trim-start').fill('0.2');await page.locator('#audio-trim-end').fill('0.8');
    const output=await result('#audio-trim-run','#audio-trim-result');
    assert.equal(output.readUInt32LE(24),rate);assert.equal(output.readUInt16LE(22),1);
    assert.deepEqual(dataChunk(output),dataChunk(input).subarray(Math.round(rate*.2)*2,Math.round(rate*.8)*2),'trim PCM '+rate);
  }
  await open('reverse');
  const input=await select(16000,2,'#audio-convert-run'),output=await result('#audio-convert-run','#audio-result');
  const src=dataChunk(input),dst=dataChunk(output);assert.equal(dst.length,src.length);
  for(let i=0;i<src.length;i+=4)assert.equal(dst.readUInt32LE(i),src.readUInt32LE(src.length-4-i));
  await open('equalizer');
  await page.locator('#audio-file').setInputFiles({name:'voice.wav',mimeType:'audio/wav',buffer:wave(16000,1)});
  await page.waitForFunction(()=>document.querySelector('#audio-status').dataset.state==='error');
  assert.equal(await page.locator('#audio-convert-run').isDisabled(),true);
  assert.match(await page.locator('#audio-status').textContent(),/44,1 и 48/);
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  console.log('A21 '+name+': 22 PCM profiles, 6 sample-exact trims, stereo reversal and explicit unsupported DSP passed');
}finally{await browser?.close();server.kill('SIGTERM');}

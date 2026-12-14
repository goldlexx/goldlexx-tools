import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const origin='http://127.0.0.1:4188';
const dir=await mkdtemp(join(tmpdir(),'goldlexx-video-'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4188','--strictPort'],{stdio:'ignore',env:process.env});
let browser;
function fixture(name, args){
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=black:s=64x64:r=10:d=1.2',...args,join(dir,name)],{stdio:'pipe'});
}
const tone=['-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1.2','-ac','2','-shortest'];
try{
  fixture('tone.webm',[...tone,'-c:v','libvpx','-c:a','libopus']);
  fixture('tone.mov',[...tone,'-c:v','mpeg4','-c:a','pcm_s16le']);
  fixture('tone.mp4',[...tone,'-c:v','libx264','-c:a','aac']);
  fixture('silent.webm',['-c:v','libvpx','-an']);
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1','-c:a','pcm_s16le',join(dir,'audio.wav')],{stdio:'pipe'});
  let ready=false;
  for(let i=0;i<80;i++){
    try{if((await fetch(origin+'/extract/')).ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)break;
    await sleep(250);
  }
  assert.ok(ready,'Vite preview did not start');
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({acceptDownloads:true});
  const external=[], nonGet=[];
  page.on('request',r=>{if(new URL(r.url()).origin!==origin)external.push(r.url());if(!['GET','HEAD'].includes(r.method()))nonGet.push(r.method());});
  await page.goto(origin+'/extract/',{waitUntil:'networkidle'});
  assert.equal(await page.locator('#audio-output-format').inputValue(),'mp3');
  await page.evaluate(()=>document.querySelector('[data-audio-tool="extract"]').addEventListener('audio:result',e=>{window.__extractBlob=e.detail.blob;}));
  async function load(name, mime){
    await page.locator('#audio-file').setInputFiles({name,mimeType:mime,buffer:await readFile(join(dir,name))});
    await page.waitForFunction(()=>!document.querySelector('#audio-file')?.disabled,null,{timeout:30000});
  }
  async function extract(format, name, mime){
    await load(name,mime);
    assert.equal(await page.locator('#audio-convert-run').isDisabled(),false,'video with audio must be readable: '+name+' — '+await page.locator('#audio-status').textContent());
    await page.locator('#audio-output-format').selectOption(format);
    await page.locator('#audio-convert-run').click();
    await page.waitForSelector('#audio-result:not([hidden])',{timeout:60000});
    const result=await page.evaluate(async()=>{
      const blob=window.__extractBlob, context=new AudioContext();
      try{
        const decoded=await context.decodeAudioData(await blob.arrayBuffer());
        const channel=decoded.getChannelData(0),start=Math.round(decoded.sampleRate*.2),end=Math.round(decoded.sampleRate*.8);
        let crossings=0, energy=0;
        for(let i=start+1;i<end;i++){if(channel[i-1]<=0&&channel[i]>0)crossings++;energy+=channel[i]**2;}
        return {mime:blob.type,size:blob.size,duration:decoded.duration,channels:decoded.numberOfChannels,hz:crossings*decoded.sampleRate/(end-start),energy};
      }finally{await context.close();}
    });
    assert.equal(result.mime,format==='mp3'?'audio/mpeg':format==='opus'?'audio/ogg':'audio/wav');
    assert.ok(result.size>1000);
    assert.ok(Math.abs(result.duration-1.2)<.18,'audio duration');
    assert.equal(result.channels,2);
    assert.ok(Math.abs(result.hz-440)<15 && result.energy>1,'extracted tone must be audible and retain its frequency');
    const dl=page.waitForEvent('download');await page.locator('#audio-download').click();
    assert.equal((await dl).suggestedFilename(),'tone.'+(format==='opus'?'ogg':format));
  }
  await extract('wav','tone.webm','video/webm');
  await extract('mp3','tone.mov','video/quicktime');
  await extract('opus','tone.webm','video/webm');
  // AAC support depends on the platform's decoder. Never report success for unsupported codecs.
  const aacSupported=await page.evaluate(async()=>{try{return (await AudioDecoder.isConfigSupported({codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2})).supported;}catch{return false;}});
  if(aacSupported)await extract('mp3','tone.mp4','video/mp4');
  else {await load('tone.mp4','video/mp4');assert.equal(await page.locator('#audio-convert-run').isDisabled(),true);assert.equal(await page.locator('#audio-status').getAttribute('data-state'),'error');}
  for(const [name,mime] of [['silent.webm','video/webm'],['audio.wav','audio/wav']]){
    await load(name,mime);
    assert.equal(await page.locator('#audio-convert-run').isDisabled(),true);
    assert.equal(await page.locator('#audio-status').getAttribute('data-state'),'error');
  }
  assert.deepEqual(external,[]);
  assert.deepEqual(nonGet,[]);
  console.log('Video extraction browser tests passed (WebM, MOV, MP4 codec capability, invalid video, WAV/MP3/Opus)');
}finally{
  await browser?.close();
  server.kill('SIGTERM');
  await rm(dir,{recursive:true,force:true});
}

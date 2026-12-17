import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium,firefox,webkit} from 'playwright';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=String(socket.address().port);await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port,dir=await mkdtemp(join(tmpdir(),'goldlexx-quality-'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
const fixtures=[
  ['wav','pcm_s16le','audio/wav',48000,2,true],
];
let browser;
try{
  const inputs=[];
  for(const [extension,encoder,mime,sampleRate,channels,required] of fixtures){
    const path=join(dir,encoder+'-'+sampleRate+'-'+channels+'.'+extension);
    execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate='+sampleRate+':duration=2','-ac',String(channels),'-c:a',encoder,path]);
    inputs.push({name:basename(path),mimeType:mime,buffer:await readFile(path),sampleRate,channels,required});
  }
  let ready=false;
  for(let i=0;i<120;i++){try{if((await fetch(origin+'/convert/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}
  assert.ok(ready,log);
  const name=process.env.AUDIO_BROWSER||'chromium',engine={chromium,firefox,webkit}[name];
  browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage(),external=[],uploads=[];
  context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  await page.goto(origin+'/convert/',{waitUntil:'networkidle'});
  const format=page.locator("#audio-output-format"),run=page.locator('#audio-convert-run');
  const status=page.locator('#audio-status');
  const picker=page.locator('#audio-file');
  const select=async fixture=>{
    await picker.setInputFiles(fixture);
    await page.waitForFunction(()=>!document.querySelector('#audio-convert-run').disabled||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:30000});
    return !(await run.isDisabled());
  };
  const download=async filename=>{
    await run.click();
    await page.waitForFunction(()=>!document.querySelector('#audio-result').hidden||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:180000});
    assert.equal(await status.getAttribute('data-state'),'info',await status.textContent());
    const dl=page.waitForEvent('download');await page.locator('#audio-download').click();const d=await dl;
    const target=join(dir,filename);await d.saveAs(target);return target;
  };
  for(const width of [320,375,430]){
    await page.setViewportSize({width,height:640});
    await page.locator('#tool-search-toggle').click();
    const dialog=page.locator('#tool-search-dialog');
    const box=await dialog.boundingBox();
    console.log('dialog',width,box);
    assert.ok(box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=641);
    await dialog.locator('form button').click();
  }
  await page.goto(origin+'/denoise/',{waitUntil:'networkidle'});
  const noise=join(dir,'noise.wav');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anoisesrc=seed=5:duration=2:amplitude=0.1:sample_rate=48000',noise]);
  const rms=file=>{
    const pcm=execFileSync('ffmpeg',['-v','error','-i',file,'-f','f32le','-']);
    assert.equal(pcm.length,96000*4);
    let sum=0;
    for(let i=0;i<pcm.length;i+=4)sum+=pcm.readFloatLE(i)**2;
    return Math.sqrt(sum/96000);
  };
  assert.ok(await select(noise));
  const ratio=rms(await download('filtered.wav'))/rms(noise);
  console.log('noise RMS ratio',ratio);
  assert.ok(ratio<.9);
  await page.goto(origin+'/convert/',{waitUntil:'networkidle'});
  await page.setViewportSize({width:320,height:640});
  for (const [type,codec,container] of [
    ['wav','pcm_s16le','wav'],['mp3','mp3','mp3'],['flac','flac','flac'],
    ['m4a','aac','mp4'],['opus','opus','ogg'],['extract','mp3','mp3']
  ]) {
    if(type==='extract'){
      await page.goto(origin+'/extract/',{waitUntil:'networkidle'});
      const video=join(dir,'test.webm');
      execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=size=160x90:duration=2','-i',join(dir,inputs[0].name),'-c:v','libvpx','-c:a','libopus',video]);
      assert.ok(await select({name:'test.webm',mimeType:'video/webm',buffer:await readFile(video)}));
    } else assert.ok(await select(inputs[0]));
    await format.selectOption(type==='extract'?'mp3':type);
    const file=await download('result-'+type);
    const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]));
    const pcm=execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','f32le','-']);
    let peak=0;
    for(let i=0;i<pcm.length;i+=4)peak=Math.max(peak,Math.abs(pcm.readFloatLE(i)));
    const [{codec_name,sample_rate,channels}]=info.streams;
    const {duration,format_name}=info.format;
    console.log({type,codec_name,sample_rate,channels,duration,format_name,peak});
    assert.equal(info.streams.length,1);
    assert.equal(codec_name,codec);
    assert.ok(format_name.split(',').includes(container));
    assert.equal(channels,2);
    assert.equal(+sample_rate,48000);
    assert.ok(Math.abs(+duration-2)<.1 && Math.abs(pcm.length/8/48000-2)<.1);
    assert.ok(peak>.03&&peak<1);
    for(const width of [320,375,430]){
      await page.setViewportSize({width,height:640});
      const button=page.locator('#audio-download');
      await button.scrollIntoViewIfNeeded();
      const b=await button.boundingBox();
      assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=641,JSON.stringify(b));
      await button.click({trial:true});
    }
  }
  await page.goto(origin+'/convert/',{waitUntil:'networkidle'});
  // The download must already be in view; a Playwright click auto-scrolls
  // and would conceal this failure. Start from the lowest visible run button.
  await page.setViewportSize({width:320,height:568});
  const visibleInViewport=async selector=>{
    const box=await page.locator(selector).boundingBox();
    assert.ok(box && box.y>=0 && box.y+box.height<=569,selector+' '+JSON.stringify(box));
  };
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await page.locator('.audio-file-picker').evaluate(el=>el.scrollIntoView({block:'center'}));
  await picker.setInputFiles({name:'invalid.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('bad')});
  await page.locator('#audio-status[data-state=error]').waitFor();
  await settle();
  await visibleInViewport('#audio-status');
  assert.ok(await select(inputs[0]));
  await format.selectOption('m4a');
  await run.evaluate(el=>el.scrollIntoView({block:'end'}));
  await run.click();
  await page.locator('#audio-download').waitFor();
  await settle();
  await visibleInViewport('#audio-status');
  await visibleInViewport('#audio-download');
  console.log('Mobile: errors and completed conversion in view without manual scrolling');
  for(const delta of [-4,0,4]){
    const path=join(dir,'boundary'+delta+'.wav'), size=128*1024**2+delta;
    const header=Buffer.from(inputs[0].buffer.subarray(0,36));
    header.writeUInt32LE(size-8,4);
    header.writeUInt32LE(96000,24);
    header.writeUInt32LE(384000,28);
    const data=Buffer.from('data0000');
    data.writeUInt32LE(size-44,4);
    const fs=await import('node:fs/promises');
    await fs.writeFile(path,Buffer.concat([header,data]));
    await fs.truncate(path,size);
    const valid=await select(path);
    console.log(size,valid,await status.textContent());
    assert.equal(valid,delta<=0);
    if(!valid)break;
    await format.selectOption('wav');
    if(delta<0){
      await run.click();
      await page.locator('#audio-convert-cancel').click();
      await page.waitForFunction(()=>!document.querySelector('#audio-file').disabled);
      assert.ok(await page.locator('#audio-result').isHidden());
      console.log('cancel',await status.textContent());
    }
    const result=await download('large'+delta+'.wav');
    console.log('output bytes',(await fs.stat(result)).size);
    assert.equal((await fs.stat(result)).size,size);
    const [audio]=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',result])).streams;
    assert.equal(audio.codec_name,'pcm_s16le');
    assert.equal(audio.channels,2);
    assert.equal(+audio.sample_rate,96000);
    assert.equal(+audio.duration_ts,(size-44)/4);
    console.log('verified WAV frames',audio.duration_ts);
  }
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}

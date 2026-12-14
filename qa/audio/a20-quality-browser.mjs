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
  ['wav','pcm_s16le','audio/wav',44100,1,true],
  ['wav','pcm_s16le','audio/wav',48000,2,true],
  ['mp3','libmp3lame','audio/mpeg',44100,2,true],
  ['flac','flac','audio/flac',48000,2,true],
  ['ogg','libvorbis','audio/ogg',44100,2,false],
  ['opus','libopus','audio/ogg',48000,1,false],
  ['m4a','aac','audio/mp4',44100,2,false],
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
  const format=page.locator('#audio-output-format'),quality=page.locator('#audio-mp3-bitrate'),run=page.locator('#audio-convert-run');
  const status=page.locator('#audio-status');
  const picker=page.locator('#audio-file');
  const select=async fixture=>{
    await picker.setInputFiles({name:fixture.name,mimeType:fixture.mimeType,buffer:fixture.buffer});
    await page.waitForFunction(()=>!document.querySelector('#audio-convert-run').disabled||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:30000});
    return !(await run.isDisabled());
  };
  const download=async filename=>{
    await run.click();
    await page.waitForFunction(()=>!document.querySelector('#audio-result').hidden||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:60000});
    assert.equal(await status.getAttribute('data-state'),'info',await status.textContent());
    const dl=page.waitForEvent('download');await page.locator('#audio-download').click();const d=await dl;
    const target=join(dir,filename);await d.saveAs(target);return target;
  };
  assert.equal(await quality.isVisible(),false);
  assert.ok(await select(inputs[1]));
  await format.selectOption('mp3');
  assert.equal(await quality.isVisible(),true);assert.equal(await quality.inputValue(),'128');
  let previousBytes=0;
  for(const rate of [32,48,64,96,128,160,192,256,320]){
    await quality.selectOption(String(rate));
    const path=await download('rate-'+rate+'.mp3');
    const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
    assert.equal(info.streams[0].codec_name,'mp3');
    assert.equal(Number(info.streams[0].bit_rate),rate*1000,'actual MP3 bitrate '+rate);
    assert.ok(Math.abs(Number(info.format.duration)-2)<.15);
    const bytes=(await readFile(path)).length;assert.ok(bytes>previousBytes,'higher bitrate must increase file size');previousBytes=bytes;
  }
  await format.selectOption('wav');assert.equal(await quality.isVisible(),false);
  for(const fixture of inputs){
    const ok=await select(fixture);
    if(!ok){assert.equal(fixture.required,false,'required fixture failed: '+fixture.name);assert.match(await status.textContent(),/не поддерживается/);console.log('INPUT_UNAVAILABLE '+name+' '+fixture.name);continue;}
    const target=await download('decoded-'+fixture.name+'.wav');
    const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',target],{encoding:'utf8'}));
    assert.equal(info.streams[0].codec_name,'pcm_s16le');assert.equal(Number(info.streams[0].sample_rate),fixture.sampleRate);assert.equal(info.streams[0].channels,fixture.channels);
    assert.ok(Math.abs(Number(info.format.duration)-2)<.15);
    console.log('INPUT_OK '+name+' '+fixture.name);
  }
  await picker.setInputFiles({name:'invalid.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('not audio')});
  await page.waitForFunction(()=>document.querySelector('#audio-status').dataset.state==='error');
  assert.equal(await run.isDisabled(),true);
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  console.log('A20 quality '+name+': nine actual MP3 bitrates, input compatibility and invalid-file handling passed');
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}

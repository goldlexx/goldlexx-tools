import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';
import {chromium,firefox,webkit} from 'playwright';
const dir=await mkdtemp(join(tmpdir(),'goldlexx-long-'));
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=String(socket.address().port);await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
function rss(){
  // Linux aggregate RSS for this test process and its descendants. Includes browser
  // overhead and shared pages; not a precise JS-heap or physical-device measurement.
  const lines=execFileSync('ps',['-eo','pid=,ppid=,rss='],{encoding:'utf8'}).trim().split('\n').map(l=>l.trim().split(/\s+/).map(Number));
  const descendants=new Set([process.pid]);let changed=true;
  while(changed){changed=false;for(const [pid,parent] of lines)if(descendants.has(parent)&&!descendants.has(pid)){descendants.add(pid);changed=true;}}
  return lines.filter(([pid])=>descendants.has(pid)).reduce((n,[,,kb])=>n+kb,0)/1024;
}
let browser;
try{
  const fixtures=[['voice-600s.wav',16000,1,600],['music-300s.wav',48000,2,300],['over-duration.wav',16000,1,601],['voice-60s.wav',16000,1,60],['music-60s.wav',48000,2,60],['over-buffer-duration.wav',16000,1,61]];
  for(const [name,rate,channels,duration] of fixtures)execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate='+rate+':duration='+duration,'-ac',String(channels),'-c:a','pcm_s16le',join(dir,name)]);
  const oversize=join(dir,'oversize.wav');const fd=await open(oversize,'w');await fd.truncate(128*1024*1024+1);await fd.close();
  let ready=false;for(let i=0;i<120;i++){try{if((await fetch(origin+'/convert/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}assert.ok(ready,log);
  const name=process.env.AUDIO_BROWSER||'chromium',engine={chromium,firefox,webkit}[name];
  browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
  const context=await browser.newContext({acceptDownloads:true}),page=await context.newPage(),external=[],uploads=[];
  context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
  await page.goto(origin+'/convert/',{waitUntil:'networkidle'});
  const keys=()=>page.evaluate(async()=>{try{const root=await navigator.storage.getDirectory(),d=await root.getDirectoryHandle('goldlexx-audio-temp');const a=[];for await(const k of d.keys())a.push(k);return a.filter(k=>k.startsWith('job-')).sort();}catch{return [];}});
  const run=page.locator('#audio-convert-run'),picker=page.locator('#audio-file'),status=page.locator('#audio-status');
  const select=async file=>{await picker.setInputFiles(join(dir,file));await page.waitForFunction(()=>!document.querySelector('#audio-convert-run').disabled||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:30000});};
  const empty=async()=>{for(let i=0;i<50;i++){if(!(await keys()).length)return;await sleep(200);}assert.deepEqual(await keys(),[],'temporary output must be removed');};
  // Probe actual Worker OPFS capability independently, without changing production code.
  await page.route(origin+'/a21-opfs-probe.js',route=>route.fulfill({contentType:'text/javascript',body:`self.onmessage=async()=>{let d,h;try{const root=await navigator.storage.getDirectory();d=await root.getDirectoryHandle('goldlexx-audio-temp',{create:true});const f=await d.getFileHandle('a21-independent-probe',{create:true});h=await f.createSyncAccessHandle();h.close();h=undefined;await d.removeEntry('a21-independent-probe');self.postMessage(true);}catch(e){try{h?.close();await d?.removeEntry('a21-independent-probe');}catch{}self.postMessage(false);}}`}));
  const opfs=await page.evaluate(()=>new Promise(resolve=>{const w=new Worker('/a21-opfs-probe.js');w.onmessage=e=>{w.terminate();resolve(e.data);};w.onerror=()=>{w.terminate();resolve(false);};w.postMessage(null);}));
  console.log('A21_OPFS '+name+' '+opfs);
  if(!opfs){
    await select('voice-600s.wav');assert.equal(await run.isDisabled(),true);assert.match(await status.textContent(),/ограничения/);
    await select('over-buffer-duration.wav');assert.equal(await run.isDisabled(),true);assert.match(await status.textContent(),/ограничения/);
  }
  const voice=opfs?'voice-600s.wav':'voice-60s.wav',music=opfs?'music-300s.wav':'music-60s.wav';
  const baseRss=rss(),measurements=[];
  for(const [file,format,duration] of [[voice,'wav',opfs?600:60],[music,'wav',opfs?300:60],[voice,'mp3',opfs?600:60]]){
    await select(file);assert.equal(await run.isDisabled(),false,await status.textContent());
    await page.locator('#audio-output-format').selectOption(format);
    const start=performance.now();let peak=rss();
    const timer=setInterval(()=>{try{peak=Math.max(peak,rss());}catch{}},500);
    try{
      await run.click();
      await page.waitForFunction(()=>!document.querySelector('#audio-result').hidden||document.querySelector('#audio-status').dataset.state==='error',null,{timeout:180000});
      assert.equal(await status.getAttribute('data-state'),'info',await status.textContent());
      const elapsed=(performance.now()-start)/1000;
      const dl=page.waitForEvent('download');await page.locator('#audio-download').click();const download=await dl;
      const target=join(dir,'result-'+file+'-'+format);await download.saveAs(target);
      const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',target],{encoding:'utf8'}));
      assert.ok(Math.abs(Number(info.format.duration)-duration)<.2);
      assert.equal(info.streams[0].codec_name,format==='wav'?'pcm_s16le':'mp3');
      assert.equal(info.streams[0].channels,file.startsWith('voice')?1:2);
      measurements.push({file,format,seconds:Math.round(elapsed*100)/100,peakAggregateRssMiB:Math.round(peak),baselineMiB:Math.round(baseRss),outputBytes:Number(info.format.size)});
      await page.locator('#audio-output-format').selectOption(format==='wav'?'mp3':'wav');await empty();
    }finally{clearInterval(timer);}
  }
  await select(voice);await page.locator('#audio-output-format').selectOption('mp3');
  await run.click();await page.locator('#audio-convert-cancel').waitFor({state:'visible'});
  // Cancel after the writer creates its own file, not just during worker startup.
  if(opfs)await page.waitForFunction(async()=>{try{const root=await navigator.storage.getDirectory(),d=await root.getDirectoryHandle('goldlexx-audio-temp');for await(const k of d.keys())if(k.startsWith('job-'))return true;}catch{}return false;},null,{timeout:30000,polling:50});
  else await page.waitForFunction(()=>Number(document.querySelector('#audio-progress').value)>0,null,{timeout:30000,polling:20});
  await page.locator('#audio-convert-cancel').click();
  await page.waitForFunction(()=>!document.querySelector('#audio-convert-run').disabled,{timeout:15000});
  assert.match(await status.textContent(),/отменена/);assert.equal(await page.locator('#audio-result').isVisible(),false);await empty();
  await select('over-duration.wav');assert.equal(await run.isDisabled(),true);assert.match(await status.textContent(),/ограничения/);
  await select('oversize.wav');assert.equal(await run.isDisabled(),true);assert.match(await status.textContent(),/ограничения/);
  await select(voice);assert.equal(await run.isDisabled(),false);
  await page.locator('#audio-output-format').selectOption('wav');await run.click();
  await page.locator('#audio-result').waitFor({state:'visible',timeout:180000});
  await page.locator('#audio-output-format').selectOption('mp3');await empty();
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  console.log('A21_LOAD '+name+' '+JSON.stringify(measurements));console.log('A21 cancellation, replacement, limits and temporary cleanup passed');
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}

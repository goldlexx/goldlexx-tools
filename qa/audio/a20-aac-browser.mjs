import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium,firefox,webkit} from 'playwright';
const socket=createServer();socket.listen(0,'127.0.0.1');await once(socket,'listening');const port=String(socket.address().port);await new Promise(r=>socket.close(r));
const origin='http://127.0.0.1:'+port,dir=await mkdtemp(join(tmpdir(),'goldlexx-aac-'));
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:['ignore','pipe','pipe'],env:process.env});
let log='';server.stdout.on('data',d=>log+=d);server.stderr.on('data',d=>log+=d);
let browser;
try{
  const path=join(dir,'fixture.wav');
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-ac','2','-c:a','pcm_s16le',path]);
  const input=await readFile(path);
  let ready=false;
  for(let i=0;i<120;i++){try{if((await fetch(origin+'/convert/')).ok){ready=true;break;}}catch{}if(server.exitCode!==null)break;await sleep(250);}
  assert.ok(ready,log);
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    if(process.env.AUDIO_BROWSER&&process.env.AUDIO_BROWSER!==name)continue;
    browser=await engine.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
    const context=await browser.newContext({acceptDownloads:true});
    const page=await context.newPage(),external=[],uploads=[];
    context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))external.push(r.url());if(!['GET','HEAD'].includes(r.method()))uploads.push(r.method());});
    for(const [route,format,ext,selector,event,duration] of [['convert','m4a','m4a','#audio-convert-run','audio:result',2],['ringtone','m4r','m4r','#audio-trim-run','audio:result',1]]){
      await page.goto(origin+'/'+route+'/',{waitUntil:'networkidle'});
      await page.locator('#audio-file').setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:input});
      await page.waitForFunction(s=>!document.querySelector(s).disabled,selector);
      if(route==='ringtone'){await page.locator('#audio-trim-end').fill('1');await page.locator('#audio-ringtone-format').selectOption(format);}
      else await page.locator('#audio-output-format').selectOption(format);
      const downloadSelector=route==='ringtone'?'#audio-trim-download':'#audio-download';
      await page.locator(selector).click();
      await page.locator(downloadSelector).waitFor({state:'visible',timeout:60000});
      const dl=page.waitForEvent('download');await page.locator(downloadSelector).click();const download=await dl;
      assert.equal(download.suggestedFilename(),route==='ringtone'?'fixture-ringtone.m4r':'fixture.m4a');
      const target=join(dir,name+'.'+ext);await download.saveAs(target);
      const bytes=await readFile(target);assert.equal(bytes.toString('ascii',4,8),'ftyp');
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_packets','-show_streams','-show_format','-of','json',target],{encoding:'utf8'}));
      assert.equal(probe.streams.length,1);const audio=probe.streams[0];
      const pts=probe.packets.map(packet=>Number(packet.pts));
      assert.ok(pts.length>1&&pts.every((time,i)=>Number.isFinite(time)&&(!i||time>pts[i-1])),
        name+' '+ext+': AAC presentation timestamps must increase');
      assert.equal(audio.codec_type,'audio');assert.equal(audio.codec_name,'aac');assert.equal(audio.profile,'LC');assert.equal(audio.channels,2);
      assert.ok(Math.abs(Number(probe.format.duration)-duration)<.15);
      const pcm=execFileSync('ffmpeg',['-v','error','-i',target,'-f','s16le','-acodec','pcm_s16le','-']);
      assert.ok(pcm.length>48000*4*(duration-.15));
      let peak=0;for(let i=0;i<pcm.length;i+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(i)));
      assert.ok(peak>1000,'decoded audio cannot be silent');
    }
    assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
    console.log('A20 '+name+': M4A and M4R valid AAC-LC audio, increasing PTS, duration, download and privacy passed');
    await browser.close();browser=undefined;
  }
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}

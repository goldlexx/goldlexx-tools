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
      if(route==='ringtone'){
        // Default fade ramps are 250 ms. Check the decoded signal, excluding
        // encoder padding after the selected second and the first few samples.
        const rate=Number(audio.sample_rate);
        const rms=start=>{
          const first=Math.round(start*rate),length=Math.round(.02*rate);
          let power=0;
          for(let i=first;i<first+length;i++)power+=pcm.readInt16LE(4*i)**2;
          return Math.sqrt(power/length);
        };
        const head=rms(.005),body=rms(.48),tail=rms(.975);
        console.log(name,'M4R fade RMS',{head,body,tail});
        assert.ok(body>500&&head<body*.25&&tail<body*.25,'ringtone must fade in and out');
      }
    }
    // Duration and PTS alone miss encoders that silently cut off the last ~50 ms.
    // Probe a non-frame-aligned end and an independent 44.1 kHz ringtone cut.
    for (const [kind,rate,channels,duration] of [['m4a',48000,1,2.257],['m4r',44100,2,1.103]]) {
      const ring=kind==='m4r', route=ring?'ringtone':'convert';
      const source=join(dir,'tail-'+kind+'.wav'),target=join(dir,name+'-tail.'+kind);
      const tone="aevalsrc='0.16*sin(2*PI*(170*t+700*t*t))+if(between(t,"+(duration-.03)+","+duration+"),0.3*sin(2*PI*5500*t),0)':s="+rate+":d="+(duration+(ring ? 0.4 : 0));
      execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i',tone,'-ac',String(channels),'-c:a','pcm_s16le',source]);
      await page.goto(origin+'/en/'+route+'/');
      await page.locator('#audio-file').setInputFiles(source);
      const run=page.locator(ring?'#audio-trim-run':'#audio-convert-run');
      await page.waitForFunction(s=>!document.querySelector(s).disabled,ring?'#audio-trim-run':'#audio-convert-run');
      if(ring){
        await page.locator('#audio-trim-end').fill(String(duration));
        // Keep the normal fade test above. This marker probe needs an unattenuated tail.
        await page.locator('#audio-fade-out').fill('0');
      }
      await page.locator(ring?'#audio-ringtone-format':'#audio-output-format').selectOption(kind);
      await run.click();
      const button=page.locator(ring?'#audio-trim-download':'#audio-download');
      await button.waitFor({state:'visible',timeout:60000});
      const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
      await download.saveAs(target);
      const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_packets','-show_streams','-of','json',target]));
      const [stream]=info.streams;
      assert.equal(stream.codec_name,'aac');assert.equal(stream.profile,'LC');
      assert.equal(+stream.sample_rate,rate);assert.equal(stream.channels,channels);
      for(const field of ['pts','dts'])assert.ok(info.packets.every((p,i,all)=>Number.isFinite(p[field])&&(!i||p[field]-all[i-1][field]===1024)),field);
      const pcm=execFileSync('ffmpeg',['-v','error','-xerror','-i',target,'-ac','1','-f','f32le','-']);
      const end=Math.round(duration*rate),length=pcm.length/4;
      // Analyze the intended end, not the end of any codec padding.
      const marker=(stop)=>{
        const count=Math.round(rate*.015);
        let x=0,y=0;
        for(let i=stop-count;i<stop;i++){
          const phase=2*Math.PI*5500*i/rate, sample=i<length?pcm.readFloatLE(i*4):0;
          x+=sample*Math.cos(phase);y+=sample*Math.sin(phase);
        }
        return 2*Math.hypot(x,y)/count;
      };
      const last=marker(end),control=marker(end-Math.round(.06*rate));
      console.log(JSON.stringify({name,kind,rate,channels,duration,end,length,last,control,firstPTS:info.packets[0].pts,packets:info.packets.length}));
      assert.ok(last>.10&&control<.01,'AAC must retain the final 5.5 kHz marker at its expected time');
      assert.ok(length>=end&&length-end<1024,'decoded length must cover the source and end within one AAC frame');
    }
    // Firefox rounds the default end of this 69,105-frame file slightly up.
    const awkward=join(dir,'fractional.wav');
    execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','sine=frequency=880:sample_rate=44100:duration=1.567','-ac','2',awkward]);
    for(const route of ['ringtone','trim']){
      await page.goto(origin+'/'+route+'/',{waitUntil:'networkidle'});
      await page.locator('#audio-file').setInputFiles(awkward);
      await page.locator('#audio-trim-end:enabled').waitFor();
      const end=page.locator('#audio-trim-end'),run=page.locator('#audio-trim-run');
      const initial=await end.inputValue();
      assert.ok(await run.isEnabled(),name+' '+route+' default end '+initial);
      if(route==='ringtone')await page.locator('#audio-ringtone-format').selectOption('m4r');
      await run.click();
      const link=page.locator('#audio-trim-download');
      await link.waitFor({state:'visible'});
      const download=page.waitForEvent('download');await link.click();
      const target=join(dir,route+'-fractional.'+(route==='trim'?'wav':'m4r'));
      await (await download).saveAs(target);
      const [audio]=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',target])).streams;
      assert.equal(audio.channels,2);
      assert.equal(+audio.sample_rate,44100);
      assert.equal(audio.codec_name,route==='trim'?'pcm_s16le':'aac');
      const decoded=execFileSync('ffmpeg',['-v','error','-i',target,'-f','s16le','-']);
      const frames=decoded.length/4;
      assert.ok(route==='trim'?frames===69105:frames>=69105&&frames<69105+1024);
      await end.fill('1.568');
      assert.ok(await run.isDisabled(),'out-of-range end must still fail');
      await end.fill(initial);
      assert.ok(await run.isEnabled(),'restoring the default must enable the operation');
      console.log(name,route,'fractional end',initial,'decoded frames',frames);
    }
    assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
    console.log('A20 '+name+': M4A and M4R valid AAC-LC audio, increasing PTS, duration, download and privacy passed');
    await browser.close();browser=undefined;
  }
}finally{await browser?.close();server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}

/** Release-mode UI, actual downloads and independent FFmpeg checks.
 * npm run build:video && node qa/video/overlay-release.mjs
 * Linux optional benchmark: node qa/video/overlay-release.mjs --profile
 */
import assert from 'node:assert/strict';
import { readFileSync,createReadStream } from 'node:fs';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep, join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
const root = fileURLToPath(new URL('../../dist-video/',import.meta.url));
const dir=await mkdtemp(join(tmpdir(),'gx-layers-'));
const profile=process.argv.includes('--profile');
const exec=(bin,args)=>execFileSync(bin,args,{maxBuffer:48*1024**2,timeout:180000});
const ff=(...args)=>exec('ffmpeg',['-hide_banner','-loglevel','error','-y',...args]);
const probe=path=>JSON.parse(exec('ffprobe',['-v','error','-show_format','-show_streams','-of','json',path]));
const data=(path,ext)=>ff('-i',path,'-map','0:v:0','-fps_mode','passthrough','-pix_fmt',ext,'-f','rawvideo','-');
const url=path=>join(dir,path);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain','.wasm':'application/wasm'};
let noEncoder=false;
// Only the profiling server wraps the worker. Counters do not change app code on disk.
const counters=`
 const perf={draws:0,encoderPeak:0,frames:0,decoderPeak:0};
 for(const [cls,method,field] of [[VideoEncoder,'encode','encoderPeak'],[VideoDecoder,'decode','decoderPeak']]){
  const native=cls.prototype[method];
  cls.prototype[method]=function(...args){
   const r=native.apply(this,args); perf[field]=Math.max(perf[field],this[method+'QueueSize']);
   if(method==='encode')perf.frames++; return r;
  };
 }
 const ctor=self.OffscreenCanvas;
 self.OffscreenCanvas=new Proxy(ctor,{construct(t,args){if(args[0]*args[1]>=230400)perf.draws++;return Reflect.construct(t,args)}});
 const send=self.postMessage.bind(self);
 self.postMessage=(m,...args)=>{if(m.type==='converted'||m.type==='failed')console.log('GX_METRICS:'+JSON.stringify(perf));return send(m,...args)};
`;
const server=createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const f=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''));
    if(!f.startsWith(resolve(root)+sep)||!(await stat(f)).isFile())throw Error();
    res.setHeader('content-type',mime[extname(f)]??'application/octet-stream');
    if(/\/assets\/worker-.*\.js$/.test(path)){
      if(profile)res.write(counters);
      if(noEncoder)res.write('self.VideoEncoder=undefined;');
    }
    createReadStream(f).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.GX_CHROME?{executablePath:process.env.GX_CHROME}:{})});
const context=await browser.newContext({serviceWorkers: 'block'});
const page=await context.newPage();
const errors=[],requests=[],metrics=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()) || /^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))requests.push(r.url().split('?')[0]);});
page.on('console',m=>{if(m.text().startsWith('GX_METRICS:'))metrics.push(JSON.parse(m.text().slice(11)));});
const entry=async(src,kind='watermark',format='mp4',lang='en')=>{
  await page.goto(origin+(lang==='ru'?'':'/en')+'/'+kind+'/');
  await page.setInputFiles('#video-converter-file',src);
  await page.selectOption('#video-converter-format',format);
  if(kind==='watermark')await page.fill('#layer-text','Тест');
};
const save=async(name,fail)=>{
  const finish=page.locator('#video-converter-status:not([data-state="working"])');
  await page.click('#video-converter-start');
  await finish.waitFor({timeout:150000});
  const message=await finish.innerText();
  if(fail){assert.match(message,fail);assert.equal(await page.isVisible('#video-converter-download'),false); console.log(name,message);return;}
  assert.equal(await finish.getAttribute('data-state'),'ready',name+' '+message);
  const event=page.waitForEvent('download');
  await page.click('#video-converter-download');
  const download=await event;
  assert.equal(extname(download.suggestedFilename()),extname(name));
  await download.saveAs(url(name));
  if(process.env.GX_OVERLAY_ARTIFACTS)await download.saveAs(join(process.env.GX_OVERLAY_ARTIFACTS,name));
  return url(name);
};
const storage=()=>page.evaluate(async()=>{const root=await navigator.storage.getDirectory();const keys=[];for await(const k of root.keys())if(k.startsWith('goldlexx-video-tmp-'))keys.push(k);return keys.length});
const empty=async()=>{for(let i=0;i<50;i++){if(await storage()===0)return;await new Promise(r=>setTimeout(r,80));}assert.equal(await storage(),0,'OPFS retains a discarded result');};
const source=(name,size,fps,seconds)=>{const src=url(name);ff('-f','lavfi','-i','color=black:s='+size+':r='+fps+':d='+seconds,'-f','lavfi','-i','sine=frequency=740:sample_rate=48000:d='+seconds,'-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',src);return src;};
async function benchmark(){
  const session=await browser.newBrowserCDPSession();
  for(const [size,fps,duration] of [['1920x1080',24,18],['640x360',3,540]]){
    if(process.env.GX_PROFILE_SIZE && size!==process.env.GX_PROFILE_SIZE)continue;
    const src=source(size+'.mp4',size,fps,duration);
    await entry(src);
    const samples=[];
    const read=async()=>{
      const snapshot=await session.send('SystemInfo.getProcessInfo');
      let group=0,renderer=0;
      for(const row of snapshot.processInfo){
        try{
          const kb=Number(readFileSync('/proc/'+row.id+'/status','utf8').match(/^VmRSS:\s+(\d+)/m)[1]);
          group+=kb;if(row.type==='renderer')renderer+=kb;
        }catch{/* short-lived process */}
      }
      if(renderer)samples.push([Date.now()-t,Math.round(group/1024),Math.round(renderer/1024)]);
    };
    const t=Date.now();
    await read();
    const timer=setInterval(()=>read().catch(()=>{}),150);
    let out;
    try{out=await save('done-'+size+'.mp4');}finally{clearInterval(timer);}
    await read();
    const info=probe(out);
    const frames=Number(info.streams[0].nb_frames);
    assert.equal(frames,fps*duration);
    assert.equal(info.streams[1].codec_name,'aac');
    const peak=i=>Math.max(...samples.map(s=>s[i]));
    const count=metrics.at(-1);
    console.log(JSON.stringify({size,fps,duration,frames,count,elapsedMs:samples.at(-1)[0],peakTreeRssMiB:peak(1),peakRendererRssMiB:peak(2),samples}));
    assert.ok(count && count.encoderPeak>0 && count.frames>=frames);
    ff('-xerror','-i',out,'-f','null','-');
    await page.fill('#layer-text','Releasing');
  }
}
try {
  console.log('Chromium',browser.version(),{profile});
  if(profile)await benchmark();else await release();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
}finally{
  await browser.close();server.close();await rm(dir,{recursive:true,force:true});
}

async function release(){
  const avc=source('black.mp4','320x180',30,3);
  const caption=async(body,shift=0,ext='vtt')=>{
    await page.setInputFiles('#layer-file',{name:'sample.'+ext,mimeType:'application/octet-stream',buffer:Buffer.from(body)});
    await page.fill('#layer-offset',String(shift));
  };
  const head='WEBVTT\n\n';
  const baseCue='00:00.500 --> 00:01.500\nНаложение';
  const tracks=async(input,output,dims=[320,180])=>{
    const inf=probe(output);
    const webm=output.endsWith('.webm');
    assert.match(inf.format.format_name,webm?/webm/:/mp4/);
    const v=inf.streams.find(x=>x.codec_type==='video'),a=inf.streams.find(x=>x.codec_type==='audio');
    assert.equal(inf.streams.length,2);
    assert.deepEqual([v.width,v.height],dims);
    assert.equal(v.codec_name,webm?'vp9':'h264');assert.equal(a.codec_name,webm?'opus':'aac');
    const pts=path=>JSON.parse(exec('ffprobe',['-v','error','-select_streams','v','-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',path])).frames.map(f=>+f.best_effort_timestamp_time);
    const before=pts(input),after=pts(output);
    assert.equal(after.length,before.length);
    assert.ok(after.every((t,i)=>Number.isFinite(t)&&(i===0||t>after[i-1])));
    const drift=Math.max(...before.map((t,i)=>Math.abs((t-before[0])-(after[i]-after[0]))));
    assert.ok(drift<.003,'VFR sample drift '+drift);
    const starts=inf.streams.map(s=>+s.start_time);
    const skew=Math.abs(starts[0]-starts[1]);
    assert.ok(skew<.055,'A/V start skew '+skew);
    const pcm=ff('-xerror','-i',output,'-map','0:a:0','-ac','1','-ar','8000','-f','s16le','-');
    assert.ok(Math.abs(pcm.length/16000-3)<.07, 'audio duration');
    assert.ok(Math.abs(+inf.format.duration-3)<.10,'container duration '+inf.format.duration);
    const tone=[];
    for(const n of [0,1,2]){
      let crossings=0;
      for(let j=n*8000+400;j<n*8000+7600;j++)if(pcm.readInt16LE(2*j)>0&&pcm.readInt16LE(2*j-2)<=0)crossings++;
      tone.push(crossings);assert.ok(Math.abs(crossings-666)<4,'audio tone '+crossings);
    }
    const pixels=data(output,'gray'),size=v.width*v.height;
    assert.equal(pixels.length,after.length*size);
    const bright=after.map((_,i)=>pixels.subarray(i*size,(i+1)*size).reduce((n,x)=>n+(x>120),0));
    console.log(JSON.stringify({name:output.split(sep).pop(),dims,format:inf.format.format_name,codecs:[v.codec_name,a.codec_name],duration:+inf.format.duration,starts,skew,drift,firstInputPts:before[0],frames:after.length,tone,bright:bright.map((n,i)=>n>12?i:null).filter(n=>n!==null)}));
    return {after,bright};
  };
  const assertRange=({after,bright},visible)=>after.forEach((t,i)=>assert.equal(bright[i]>12,visible(t,i),'frame '+i+', PTS '+t+', white pixels '+bright[i]));
  const standard=async (input,filename,opts={})=>{
    const {isLogo,format='mp4',text=head+baseCue,shift=0,ext='vtt',dims,lang}=opts;
    await entry(input,isLogo?'watermark':'subtitles',format,lang);
    if(!isLogo)await caption(text,shift,ext);
    const path=await save(filename+'.'+format);
    return tracks(input,path,dims);
  };
  await entry(avc,'subtitles');
  for (const [label,body,offset] of [['empty','',0],['empty offset',head+baseCue,''],['too low',head+baseCue,-61],['invalid time',head+'00:00.xyz --> 00:01.100\nText',0]]) {
    await caption(body,offset);
    await save(label,/Check overlay|Check text|offset/i);
    await empty();
  }
  // Check other failure paths with a fresh page.
  await entry(avc,'subtitles');
  for(const [name,offset] of [['outside left',-3],['outside right',3]]) {
    await caption(head+baseCue,offset);
    await save(name,/No subtitles fall on video frames/);await empty();
  }
  await caption(head+Array(7).fill(baseCue).join('\n\n'));
  await save('too dense',/More than six lines/);await empty();
  noEncoder=true;
  await entry(avc);
  await save('no AVC encoder',/cannot decode.*codec/);
  await empty();
  noEncoder=false;
  const long=source('cancel.mp4','1280x720',25,20);
  await entry(long);
  await page.click('#video-converter-start');
  await page.waitForFunction(()=>+document.querySelector('#video-converter-progress').value>0);
  await page.click('#video-converter-cancel');
  await page.waitForSelector('#video-converter-status[data-state="idle"]');
  assert.match(await page.innerText('#video-converter-status'),/cancelled/i);
  await empty();
  console.log('cancelled: OPFS empty');
  await page.setInputFiles('#video-converter-file',avc);
  const rerun=await save('retry.mp4');
  assertRange(await tracks(avc,rerun),()=>true);
  const nested=head+'00:00.300 --> 00:02.500\nЛиния один\n\n00:00.900 --> 00:01.600\nЛиния два';
  const result=await standard(avc,'nested',{text:nested});
  assertRange(result,t=>t>=.3&&t<2.5);
  assert.ok(result.bright[36]>result.bright[15]*1.4 && result.bright[36]>result.bright[60]*1.4,'both captions should be painted');
  const start='1\r\n00:00:00,100 --> 00:00:01,100\r\nКириллица\r\nВторая строка\r\n\r\n2\r\n00:00:04,100 --> 00:00:04,800\r\nЗа роликом';
  assertRange(await standard(avc,'left',{text:start,shift:-.5,ext:'srt',lang:'ru'}),t=>t<.6);
  assertRange(await standard(avc,'right',{text:head+'00:00.100 --> 00:01.200\nНа экране\n\n00:01.500 --> 00:02.000\nДальше',shift:2}),t=>t>=2.1);
  assertRange(await standard(avc,'brief',{text:head+'00:00.501 --> 00:00.510\nКоротко'}),(_,i)=>i===15);
  const mov=url('avc.mov'),rot=url('rot.mp4'),web=url('vp9.webm'),vfr=url('vfr.mp4'),offset=url('offset.mp4');
  ff('-i',avc,'-c','copy',mov);
  try { ff('-display_rotation','90','-i',avc,'-c','copy',rot); }
  catch { ff('-i',avc,'-c','copy','-metadata:s:v:0','rotate=90',rot); }
  assert.ok(probe(rot).streams[0].side_data_list?.some(d=>d.rotation===90),'fixture lacks 90-degree display matrix');
  ff('-i',avc,'-c:v','libvpx-vp9','-c:a','libopus',web);
  ff('-i',avc,'-vf','select=lt(t\\,1)+not(mod(n\\,2))','-fps_mode','vfr','-c:v','libx264','-c:a','copy',vfr);
  ff('-i',avc,'-c','copy','-output_ts_offset','4',offset);
  const inRange=t=>t>=.50&&t<1.50;
  assertRange(await standard(mov,'mov-avc'),inRange);
  assertRange(await standard(rot,'rot',{dims:[180,320]}),inRange);
  assertRange(await standard(vfr,'vfr'),inRange);
  assertRange(await standard(web,'vp9-sub',{format:'webm'}),inRange);
  assertRange(await standard(web,'vp9-text',{format:'webm',isLogo:true}),()=>true);
  const vp9=url('vp9.mp4'),pcm=url('pcm.mov');
  ff('-i',avc,'-c:v','libvpx-vp9','-c:a','copy',vp9);
  ff('-i',avc,'-c:v','copy','-c:a','pcm_s16le','-t','3',pcm);
  assertRange(await standard(vp9,'vp9-in-mp4'),inRange);
  assertRange(await standard(pcm,'avc-pcm-mov',{format:'webm'}),inRange);
  const shifted=await standard(offset,'first-pts');
  assertRange(shifted,inRange);
  assertRange(await standard(avc,'last-frame',{text:head+'00:02.980 --> 00:03.200\nLAST'}),(_,i)=>i===89);
  const png=url('half.png');
  ff('-f','lavfi','-i','color=white:s=80x40,format=rgba,drawbox=x=0:y=0:w=40:h=40:c=black@0:t=fill:replace=1','-frames:v','1',png);
  for(const [w,h,pos,scale,opacity] of [[320,180,'tl',20,50],[640,360,'br',40,100],[180,320,'center',30,75]]) {
    const inp=source(pos+'.mp4',w+'x'+h,15,3);
    await entry(inp);await page.setInputFiles('#layer-file',png);
    await page.selectOption('#layer-position',pos);
    for(const [id,value] of [['scale',scale],['opacity',opacity]])await page.locator('#layer-'+id).evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}))},value);
    const out=await save('logo-'+pos+'.mp4');await tracks(inp,out,[w,h]);
    const g=data(out,'gray'),width=w*scale/100,height=width/2;
    const x=pos==='center'?(w-width)/2:pos==='tl'?w*.04:.96*w-width,y=pos==='center'?(h-height)/2:pos==='tl'?h*.05:.95*h-height;
    const at=p=>g[Math.round(y+height/2)*w+Math.round(x+width*p)];
    console.log({pos,opacity,transparent:at(.25),white:at(.75)});
    assert.ok(at(.25)<10 && Math.abs(at(.75)-255*opacity/100)<10);
  }
}

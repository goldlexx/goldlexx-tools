import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices } from 'playwright';

let origin;
const dist = fileURLToPath(new URL('../../dist-video/', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'video-quality-'));
let browser, server;
const ffmpeg = args => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: 240000, maxBuffer: 32 * 1024 ** 2 });
const probe = path => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8', timeout: 30000 }));
const near = (a, b, tol, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, label + ': ' + a + ' expected ' + b);
try {
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain', '.xml': 'application/xml' };
  const root = resolve(dist);
  server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
      if (!path.startsWith(root + sep)) { res.writeHead(403).end(); return; }
      const info = await stat(path);
      if (!info.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') res.end(); else createReadStream(path).on('error', () => res.destroy()).pipe(res);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(origin);
  assert.equal(response.status, 200, 'Static VIDEO preview did not start');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  const errors = [], uploads = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!['GET', 'HEAD'].includes(r.method())) uploads.push(r.method() + ' ' + r.url()); });
  await page.goto(origin, { waitUntil: 'networkidle' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const src=join(dir,'in.webm');
  ffmpeg(['-f','lavfi','-i','color=black:s=320x180:d=2','-f','lavfi','-i','sine=d=2','-c:v','libvpx-vp9','-c:a','libopus',src]);
  await page.setViewportSize({width:360,height:800});
  page.setDefaultTimeout(5000);
  for(const name of ['srt','vtt','png','jpg','text']){
    const sub=['srt','vtt'].includes(name);
    await page.goto(origin+(name==='vtt'||name==='jpg'?'/en':'')+(sub?'/subtitles/':'/watermark/'));
    await page.setInputFiles('#video-converter-file',src);
    await page.selectOption('#video-converter-format','webm');
    const attach=buffer=>page.setInputFiles('#layer-file',{name:'test.'+name,mimeType:'application/octet-stream',buffer});
    if(sub){
      await attach(Buffer.from('1\n00:00:00,000 --> 00:00:01,000\n<script>'));
      await page.waitForFunction(()=>document.querySelector('#layer-note').textContent.length);
      await attach(Buffer.from((name==='srt'?'1\n00:00:00,300 --> 00:00:01,300':'WEBVTT\n\n00:00.300 --> 00:01.300')+'\nЖора\nПривет'));
      await page.fill('#layer-offset','0.2');
      await page.evaluate(()=>document.querySelector('#video-trim-source').currentTime=.8);
    }else if(name==='text')await page.fill('#layer-text','Жора');
    else{
      const path=join(dir,'logo.'+name);
      ffmpeg(['-f','lavfi','-i','color=red:s=64x32','-frames:v','1','-threads','1',path]);
      await attach(await readFile(path));
      await page.selectOption('#layer-position','tl');
      await page.fill('#layer-scale','30');
      await page.fill('#layer-opacity','60');
    }
    await page.waitForSelector('#layer-frame');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=360));
    await page.click('#video-converter-start');
    await page.waitForSelector('#video-converter-download').catch(async e=>{console.error(errors,await page.textContent('#video-converter-status'));throw e;});
    const out=join(dir,name+'.webm');
    const pending=page.waitForEvent('download');
    await page.click('#video-converter-download');
    await (await pending).saveAs(out);
    const info=probe(out);
    near(+info.format.duration,2,.05,'duration');
    assert.equal(info.streams.length,2);
    const audio=p=>ffmpeg(['-i',p,'-map','0:a','-c','copy','-f','hash','-']).toString();
    const pcm=ffmpeg(['-i',out,'-map','0:a','-ac','1','-ar','8000','-f','s16le','-']);
    near(pcm.length/16000,2,.05,'audio');
    for(let k=0;k<4;k++){let n=0; for(let i=100+k*4000;i<3900+k*4000;i++)if(pcm.readInt16LE(i*2)>1000 && pcm.readInt16LE(i*2-2)<=1000)n++; near(n,209,3,'tone');}
    const pixels=ffmpeg(['-i',out,'-pix_fmt','rgb24','-f','rawvideo','-']);
    const frames=[];
    for(let i=0;i<pixels.length;i+=320*180*3){
      let n=0;
      for(let j=0;j<320*180;j++){
        const red=pixels[i+j*3],x=j%320,y=Math.floor(j/320);
        if(red>80){
          assert(sub?y>=130:name==='text'?x>210 && y>130:x<115 && y<63 && red<210);
          n++;
        }
      }
      frames.push(n);
    }
    console.log(name,info.format.duration,audio(out).trim(),frames.join(','));
    assert.equal(frames.length,50);
    frames.forEach((n,i)=>assert(sub && (i<13||i>=38)?n===0:n>100));
  }
  const motion=join(dir,'motion.webm');
  ffmpeg(['-f','lavfi','-i','testsrc2=s=640x360:d=3','-f','lavfi','-i','sine=d=3','-c:v','libvpx-vp9','-deadline','realtime','-b:v','3M','-c:a','libopus',motion]);
  for(const mb of [.1,.45]){
    await page.goto(origin+'/compressor/');
    await page.setInputFiles('#video-converter-file',motion);
    await page.selectOption('#video-converter-format','webm');
    await page.selectOption('#video-compression-quality','target');
    await page.fill('#target-mb',String(mb));
    await page.click('#video-converter-start');
    await page.waitForSelector('#video-converter-download').catch(async e=>{console.error(errors,await page.textContent('#video-converter-status'));throw e;});
    const pending=page.waitForEvent('download');
    await page.click('#video-converter-download');
    const out=join(dir,mb+'.webm');
    await (await pending).saveAs(out);
    const bytes=(await stat(out)).size;
    const label=await page.textContent('#video-compression-difference');
    console.log('target',mb,bytes,label);
    assert(label.includes(bytes<=mb*1e6?'В пределах цели':'Цель превышена'));
    const info=probe(out);
    assert.equal(info.streams.length,2);
    near(+info.format.duration,3,.05,'target duration');
    ffmpeg(['-xerror','-i',out,'-f','null','-']);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(uploads,[]);
}finally{await browser?.close();server?.close();await rm(dir,{recursive:true,force:true});}

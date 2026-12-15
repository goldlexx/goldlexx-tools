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
  const sourcePath = join(dir, 'motion.webm'), tonePath = join(dir, 'tone.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '6', '-threads', '4', '-b:v', '6M', '-c:a', 'libopus', '-b:a', '96k', '-shortest', sourcePath]);
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=2', '-c:a', 'pcm_s16le', tonePath]);
  // A genuine MP4 with a standards-compliant free box at the end tests
  // large File/OPFS handling without pretending the padding is video complexity.
  const largePath = join(dir, 'large-80mb.mp4');
  ffmpeg(['-i', sourcePath, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-movflags', '+faststart', largePath]);
  const mp4 = await readFile(largePath), total = 80 * 1024 ** 2;
  assert.ok(mp4.length < total - 8);
  const padding = Buffer.alloc(total - mp4.length);
  padding.writeUInt32BE(padding.length, 0); padding.write('free', 4);
  await writeFile(largePath, Buffer.concat([mp4, padding]));
  assert.equal((await stat(largePath)).size, total);
  near(Number(probe(largePath).format.duration), 8, 0.2, 'Padded MP4 duration');
  const source = await readFile(sourcePath), tone = await readFile(tonePath);
  assert.ok(source.length > 200000, 'Motion fixture unexpectedly small');
  const assets = new URL('../../dist-video/assets/', import.meta.url), workers = [];
  for (const name of await readdir(assets)) if (/^worker-.*\.js$/.test(name) && (await readFile(new URL(name, assets), 'utf8')).includes('split-created')) workers.push(name);
  assert.equal(workers.length, 1);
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
  const outputs = await page.evaluate(async ({ workerUrl, source, tone }) => {
    const file = (data, name, type) => new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type });
    const video = file(source, 'motion.webm', 'video/webm'), audio = file(tone, 'tone.wav', 'audio/wav');
    const root = await navigator.storage.getDirectory();
    const entries = async () => { const names = []; for await (const [name] of root.entries()) if (name.startsWith('goldlexx-video-tmp-')) names.push(name); return names.sort(); };
    const baseline = JSON.stringify(await entries());
    const outputs = [];
    async function run(label, request, optionalCodec = false) {
      const jobId = crypto.randomUUID(), worker = new Worker(workerUrl, { type: 'module' }), began = performance.now();
      let timer;
      try {
        const response = await new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Timeout: ' + label)), 240000);
          worker.onerror = e => reject(new Error(label + ': ' + e.message));
          worker.onmessageerror = () => reject(new Error(label + ': message error'));
          worker.onmessage = ({ data }) => { if (data.jobId === jobId && data.type !== 'progress') resolve(data); };
          worker.postMessage({ ...request, jobId });
        });
        if (response.type === 'failed' && optionalCodec && response.code === 'codec-unavailable') { outputs.push({ label, skipped: response.code }); return; }
        if (response.type !== 'converted') throw new Error(label + ': ' + JSON.stringify(response));
        const result = response.result;
        try {
          const bytes = new Uint8Array(await result.file.arrayBuffer());
          let str = '';
          for (let i = 0; i < bytes.length; i += 32768) str += String.fromCharCode(...bytes.subarray(i, i + 32768));
          outputs.push({ label, extension: result.format, data: btoa(str), seconds: (performance.now() - began) / 1000, size: bytes.length });
        } finally { if (result.temporaryEntry) await root.removeEntry(result.temporaryEntry); }
      } finally { clearTimeout(timer); worker.terminate(); }
    }
    await run('convert', { type: 'convert', file: video, format: 'webm' });
    await run('compress', { type: 'convert', file: video, format: 'webm', options: { compression: 'medium' } });
    await run('compress-low', { type: 'convert', file: video, format: 'webm', options: { compression: 'low' } });
    await run('trim', { type: 'convert', file: video, format: 'webm', options: { trim: { start: 2, end: 5 } } });
    await run('resize', { type: 'convert', file: video, format: 'webm', options: { resize: { width: 1280, height: 720, fit: 'contain' } } });
    await run('rotate', { type: 'convert', file: video, format: 'webm', options: { transform: { rotation: 90, mirror: 'none' } } });
    await run('mute', { type: 'convert', file: video, format: 'webm', options: { removeAudio: true } });
    await run('replace', { type: 'sound-video', file: video, audio, format: 'webm', options: { mode: 'replace', volume: 1, originalVolume: 0 } });
    await run('mix', { type: 'sound-video', file: video, audio, format: 'webm', options: { mode: 'mix', volume: 0.6, originalVolume: 0.6 } });
    await run('speed', { type: 'speed-video', file: video, format: 'webm', options: { factor: 2, mute: false } });
    await run('mp4', { type: 'convert', file: video, format: 'mp4' }, true);
    if (JSON.stringify(await entries()) !== baseline) throw new Error('OPFS cleanup regression');
    return outputs;
  }, { workerUrl: '/assets/' + workers[0], source: source.toString('base64'), tone: tone.toString('base64') });
  const expected = {
    convert: [1920,1080,8,true], compress:[1920,1080,8,true], 'compress-low':[1920,1080,8,true], trim:[1920,1080,3,true], resize:[1280,720,8,true],
    rotate:[1080,1920,8,true], mute:[1920,1080,8,false], replace:[1920,1080,8,true], mix:[1920,1080,8,true],
    speed:[1920,1080,4,true], mp4:[1920,1080,8,true],
  };
  // Independently decode audio to PCM and measure the actual tone amplitudes.
  function spectrum(path, start, duration, frequencies) {
    const raw = ffmpeg(['-ss', String(start), '-i', path, '-t', String(duration), '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1']);
    const n = Math.floor(raw.length / 4); assert.ok(n > 1000);
    let energy = 0; const sums = frequencies.map(() => [0,0]);
    for (let i = 0; i < n; i++) {
      const x = raw.readFloatLE(i * 4); energy += x*x;
      for (let k = 0; k < frequencies.length; k++) { const angle = 2*Math.PI*frequencies[k]*i/48000; sums[k][0] += x*Math.cos(angle); sums[k][1] += x*Math.sin(angle); }
    }
    return { rms: Math.sqrt(energy/n), amplitudes: sums.map(([a,b]) => 2*Math.hypot(a,b)/n) };
  }
  for (const output of outputs) {
    if (output.skipped) { console.log('VIDEO QUALITY SKIP ' + output.label + ': ' + output.skipped); continue; }
    const path = join(dir, output.label + '.' + output.extension);
    await writeFile(path, Buffer.from(output.data, 'base64'));
    const info = probe(path), v = info.streams.find(s => s.codec_type === 'video'), a = info.streams.find(s => s.codec_type === 'audio');
    const [w,h,d,hasAudio] = expected[output.label];
    assert.ok(v, output.label + ': missing video'); assert.equal(v.width,w); assert.equal(v.height,h); assert.equal(Boolean(a),hasAudio);
    near(Number(info.format.duration),d,0.2,output.label+' duration');
    // Decode the entire file independently, not only its container header.
    ffmpeg(['-i', path, '-map', '0:v:0', ...(hasAudio ? ['-map','0:a:0'] : []), '-f','null','-']);
    if (output.label === 'replace') {
      const early = spectrum(path,0.3,1,[440,880]), late = spectrum(path,3,1,[440,880]);
      assert.ok(early.amplitudes[1] > 0.025 && early.amplitudes[0] < early.amplitudes[1]*0.1, JSON.stringify(early));
      assert.ok(late.rms < 0.003, 'Replace tail is not silent: '+JSON.stringify(late));
    }
    if (output.label === 'mix') {
      const early = spectrum(path,0.3,1,[440,880]), late = spectrum(path,3,1,[440,880]);
      assert.ok(early.amplitudes.every(x => x > 0.015), 'Both tones must remain: '+JSON.stringify(early));
      assert.ok(late.amplitudes[0] > 0.015 && late.amplitudes[1] < late.amplitudes[0]*0.1, 'Original audio must continue: '+JSON.stringify(late));
    }
    if (output.label === 'speed') {
      const s = spectrum(path,0.4,1,[440,880]);
      assert.ok(s.amplitudes[1] > 0.025 && s.amplitudes[0] < s.amplitudes[1]*0.1, '2x pitch mismatch: '+JSON.stringify(s));
    }
    console.log('VIDEO QUALITY PASS '+JSON.stringify({ label: output.label, seconds: Number(output.seconds.toFixed(2)), inputBytes: source.length, outputBytes: output.size, width:w,height:h,duration:Number(info.format.duration),audio:hasAudio }));
  }
  const medium = outputs.find(o => o.label === 'compress'), low = outputs.find(o => o.label === 'compress-low');
  assert.ok(low.size < medium.size, 'Low quality must reduce this controlled fixture relative to medium');
  console.log('VIDEO COMPRESSION ' + JSON.stringify({original:source.length,medium:medium.size,low:low.size,lowSavingsPercent:Math.round((1-low.size/source.length)*100)}));
  // Verify a compatible AVC/AAC MP4 can be saved without an H.264 encoder.
  await page.goto(origin + '/en/converter/', { waitUntil: 'domcontentloaded' });
  await page.locator('#video-converter-file').setInputFiles(largePath);
  await page.locator('#video-converter-format').selectOption('mp4');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout: 240000 });
  const [mp4Download] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
  assert.equal(await mp4Download.failure(), null);
  const mp4ResultPath = await mp4Download.path(), mp4Info = probe(mp4ResultPath);
  assert.equal(mp4Info.streams.find(s=>s.codec_type==='video').codec_name,'h264');
  assert.equal(mp4Info.streams.find(s=>s.codec_type==='audio').codec_name,'aac');
  near(Number(mp4Info.format.duration),8,0.2,'MP4 remux duration');
  ffmpeg(['-i',mp4ResultPath,'-map','0:v:0','-map','0:a:0','-f','null','-']);
  console.log('VIDEO QUALITY PASS 80 MB MP4 AVC/AAC remux without encoder');
  // Use native file selection rather than sending 80 MB through page.evaluate.
  await page.goto(origin + '/en/converter/', { waitUntil: 'domcontentloaded' });
  await page.locator('#video-converter-file').setInputFiles(largePath);
  await page.locator('#video-converter-format').selectOption('webm');
  await page.locator('#video-converter-start').click();
  await page.locator('#video-converter-status[data-state="ready"], #video-converter-status[data-state="error"]').waitFor({ timeout: 240000 });
  const state = await page.locator('#video-converter-status').getAttribute('data-state');
  if (state === 'error') {
    // H.264 decoding can be unavailable in the bundled Chromium. Do not silently
    // count a codec skip as a successful large-file conversion.
    const msg = await page.locator('#video-converter-status').textContent();
    assert.match(msg, /codec/i);
    console.log('VIDEO QUALITY SKIP large MP4 conversion: ' + msg);
  } else {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#video-converter-download').click()]);
    assert.equal(await download.failure(), null);
    const path = await download.path(), info = probe(path);
    near(Number(info.format.duration),8,0.2,'80 MB source duration');
    assert.equal(info.streams.find(s=>s.codec_type==='video').width,1920);
    ffmpeg(['-i',path,'-map','0:v:0','-map','0:a:0','-f','null','-']);
    console.log('VIDEO QUALITY PASS 80 MB MP4 via native file picker and local conversion');
  }
  assert.deepEqual(errors,[]); assert.deepEqual(uploads,[]);
  console.log('VIDEO QUALITY: independent FFmpeg decode and audio spectrum checks complete.');
  await context.close();

  // A separate mobile context exercises native file selection, downloads,
  // repeated jobs and CPU throttling. This is not a physical Android device.
  const mobile = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers:'allow', acceptDownloads:true });
  const phone = await mobile.newPage(), mobileErrors = [];
  phone.on('pageerror', e => mobileErrors.push(e.message));
  await phone.goto(origin + '/en/converter/', { waitUntil:'networkidle' });
  await phone.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await phone.reload({ waitUntil:'networkidle' });
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cdp = await mobile.newCDPSession(phone);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await mobile.setOffline(true);
  for (const [label, inputPath, route] of [['convert80',largePath,'converter'],['compress1080',sourcePath,'compressor'],['convertAgain',sourcePath,'converter']]) {
    const began = performance.now();
    await phone.goto(origin + '/en/' + route + '/', { waitUntil:'domcontentloaded' });
    await phone.locator('#video-converter-file').setInputFiles(inputPath);
    await phone.locator('#video-converter-format').selectOption('webm');
    await phone.locator('#video-converter-start').tap();
    await phone.locator('#video-converter-status[data-state="ready"]').waitFor({ timeout:240000 });
    const [download] = await Promise.all([phone.waitForEvent('download'),phone.locator('#video-converter-download').tap()]);
    assert.equal(await download.failure(),null);
    const path = await download.path(), info=probe(path);
    near(Number(info.format.duration),8,0.2,label+' mobile duration');
    ffmpeg(['-i',path,'-map','0:v:0','-map','0:a:0','-f','null','-']);
    const dims=await phone.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));
    assert.ok(dims.s<=dims.w+1,label+' mobile overflow');
    console.log('VIDEO MOBILE EMULATION PASS '+JSON.stringify({label,seconds:Number(((performance.now()-began)/1000).toFixed(2)),outputBytes:(await stat(path)).size}));
  }
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
  assert.deepEqual(mobileErrors,[]);
  await mobile.close();
} finally {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(dir,{recursive:true,force:true});
}

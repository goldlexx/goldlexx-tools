import assert from 'node:assert/strict';
import { readFile, readdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4190, origin = 'http://127.0.0.1:' + port;
const dir = await mkdtemp(join(tmpdir(), 'video-quality-'));
let browser, server;
const ffmpeg = args => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: 240000, maxBuffer: 32 * 1024 ** 2 });
const probe = path => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8', timeout: 30000 }));
const near = (a, b, tol, label) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol, label + ': ' + a + ' expected ' + b);
try {
  const sourcePath = join(dir, 'motion.webm'), tonePath = join(dir, 'tone.wav');
  ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '6', '-threads', '4', '-b:v', '6M', '-c:a', 'libopus', '-b:a', '96k', '-shortest', sourcePath]);
  ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=2', '-c:a', 'pcm_s16le', tonePath]);
  const source = await readFile(sourcePath), tone = await readFile(tonePath);
  assert.ok(source.length > 200000, 'Motion fixture unexpectedly small');
  const assets = new URL('../../dist-video/assets/', import.meta.url), workers = [];
  for (const name of await readdir(assets)) if (/^worker-.*\.js$/.test(name) && (await readFile(new URL(name, assets), 'utf8')).includes('split-created')) workers.push(name);
  assert.equal(workers.length, 1);
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist-video', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'ignore', env: { ...process.env, IMAGE_TOOLS_DIRECTION: 'video', VIDEO_PRODUCTION: 'true', SITE_ORIGIN: 'https://video.goldlexx.ru' } });
  let ready = false;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(origin)).ok) { ready = true; break; } } catch {} await delay(250); }
  assert.ok(ready);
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
    convert: [1920,1080,8,true], compress:[1920,1080,8,true], trim:[1920,1080,3,true], resize:[1280,720,8,true],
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
  assert.deepEqual(errors,[]); assert.deepEqual(uploads,[]);
  console.log('VIDEO QUALITY: independent FFmpeg decode and audio spectrum checks complete.');
  await context.close();
} finally {
  if (browser) await browser.close();
  if (server) server.kill('SIGTERM');
  await rm(dir,{recursive:true,force:true});
}

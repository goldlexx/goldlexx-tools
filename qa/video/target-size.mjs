import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dir = await mkdtemp(join(tmpdir(), 'video-target-'));
const root = fileURLToPath(new URL('../../dist-video', import.meta.url));
const toneSource = join(dir, 'tone.webm'), silentSource = join(dir, 'silent.webm');
const compactSource = join(dir, 'compact.webm');
const mime = { '.html': 'text/html;charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
let browser, server, origin, seq = 0;
const ffmpeg = (args, opts = {}) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: 60_000, maxBuffer: 8 * 1024 ** 2, cwd: dir, ...opts });
const src = ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=3'];
const configureVideo = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '6', '-threads', '4', '-b:v', '3M'];

function probe(path) {
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_packets', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8', timeout: 30_000 }));
}

async function inspect(path, format, sound, source) {
  const size = (await stat(path)).size;
  const { streams, packets, format: f } = probe(path);
  const expectedVideo = format === 'mp4' ? 'h264' : 'vp9';
  const expectedAudio = format === 'mp4' ? 'aac' : 'opus';
  assert.ok(format === 'mp4' ? f.format_name.includes('mp4') : f.format_name.includes('webm'));
  assert.deepEqual(streams.map(s => s.codec_name), sound ? [expectedVideo, expectedAudio] : [expectedVideo]);
  assert.deepEqual([streams[0].width, streams[0].height, Number(streams[0].nb_read_frames)], [640, 360, 75]);
  assert.ok(Math.abs(Number(f.duration) - 3) < .09, 'Output duration changed: ' + f.duration);
  const packetBytes = streams.map(s => packets.filter(p => p.stream_index === s.index).reduce((sum, p) => sum + Number(p.size), 0));
  const end = streams.map((s, i) => Math.max(...packets.filter(p => p.stream_index === s.index)
    .map(p => Number(p.pts_time) + (p.duration_time ? Number(p.duration_time) : i ? .02 : .04))));
  assert.ok(end.every(t => Math.abs(t - 3) < .08), 'Unexpected A/V endpoint: ' + end);
  if (sound) {
    for (let second = 0; second < 3; second++) {
      const pcm = ffmpeg(['-ss', String(second + .08), '-i', path, '-t', '0.75', '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1']);
      const samples = pcm.length / 4;
      assert.ok(samples > 35_000, 'Short audio window');
      let a = 0, b = 0;
      for (let i = 0; i < samples; i++) {
        const sample = pcm.readFloatLE(i * 4), phase = 2 * Math.PI * 440 * i / 48000;
        a += sample * Math.cos(phase);
        b += sample * Math.sin(phase);
      }
      assert.ok(2 * Math.hypot(a, b) / samples > .05, 'Reference 440 Hz tone lost at second ' + second);
    }
  }
  const statName = 'ssim-' + seq + '.txt';
  ffmpeg(['-i', source, '-i', path, '-lavfi',
    '[0:v]settb=AVTB,setpts=PTS-STARTPTS[a];[1:v]settb=AVTB,setpts=PTS-STARTPTS[b];[b][a]ssim=stats_file=' + statName,
    '-an', '-f', 'null', '-']);
  const values = [...(await readFile(join(dir, statName), 'utf8')).matchAll(/All:([0-9.]+)/g)].map(m => Number(m[1]));
  assert.equal(values.length, 75);
  const ssim = values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(ssim > .90, 'Synthetic fixture quality fell below 0.90 SSIM: ' + ssim);
  return { bytes: size, codec: streams.map(s => s.codec_name), video: packetBytes[0], audio: packetBytes[1] ?? 0,
    overhead: size - packetBytes.reduce((a, b) => a + b, 0), duration: f.duration, end, ssim: Number(ssim.toFixed(5)) };
}

async function run({ target, compact = false, sound = true, mode = 'target', format = 'webm', lang = 'en', fault = '', cancel = false,
  expectPasses, expectOvershoot = false, reject = false, probeAac = false, retryAfterCancel = false }) {
  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' });
  const errors = [], external = [], writes = [];
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      if (!request.url().startsWith(origin + '/')) { external.push(request.url()); return route.abort(); }
      if (!['GET', 'HEAD'].includes(request.method())) { writes.push(request.method()); return route.abort(); }
      if (!fault || !/\/assets\/worker-[^/]+\.js$/.test(request.url())) return route.continue();
      const rsp = await route.fetch();
      const patch = fault === 'memory'
        ? 'Object.defineProperty(navigator.storage, "getDirectory", { value: undefined });'
        : `let testPass; const nativePost = self.postMessage.bind(self);
           self.postMessage = (data, ...args) => { if (data.progress?.pass) testPass = data.progress.pass; nativePost(data, ...args); };
           const nativeConfigure = VideoEncoder.prototype.configure;
           VideoEncoder.prototype.configure = function(cfg) { if (testPass === 2) throw new Error("test: second encoder"); return nativeConfigure.call(this,cfg); };`;
      return route.fulfill({ response: rsp, body: patch + '\n' + await rsp.text() });
    });
    await context.addInitScript(cancel => {
      window.targetTrace = [];
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener('message', ({ data }) => {
            if (data.type !== 'progress' || data.progress?.phase !== 'convert' || !data.progress?.pass) return;
            window.targetTrace.push(data.progress.pass);
            if (cancel && data.progress.pass === 2 && data.progress.value > 0 && !window.targetAborted) {
              window.targetAborted = true;
              document.querySelector('#video-converter-cancel').click();
            }
          });
        }
      };
    }, cancel);
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin + (lang === 'en' ? '/en/compressor/' : '/compressor/'));
    let aacSupported;
    if (probeAac) {
      aacSupported = await page.evaluate(async () => (await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 1, bitrate: 128000
      })).supported);
      reject = !aacSupported;
    }
    const source = compact ? compactSource : sound ? toneSource : silentSource;
    await page.locator('#video-converter-file').setInputFiles(source);
    await page.locator('#video-compression-quality').selectOption(mode);
    await page.locator('#video-converter-format').selectOption(format);
    if (mode === 'target') await page.locator('#target-mb').fill(String(target / 1e6));
    const opfs = () => page.evaluate(async () => {
      const entries = [];
      for await (const name of (await navigator.storage.getDirectory()).keys()) {
        if (name.startsWith('goldlexx-video-tmp-')) entries.push(name);
      }
      return entries;
    });
    const passTrace = () => page.evaluate(() => [...new Set(window.targetTrace)]);
    const status = page.locator('#video-converter-status'), start = page.locator('#video-converter-start');
    const download = page.locator('#video-converter-download');
    await start.click();
    if (cancel || reject) {
      const text = cancel ? /cancelled/i : probeAac ? /cannot decode|cannot.*codec/i : /outside the range/i;
      await status.filter({ hasText: text }).waitFor({ timeout: 30_000 });
      assert.equal(await status.getAttribute('data-state'), cancel ? 'idle' : 'error');
      assert.equal(await download.isVisible(), false);
      const passes = await passTrace(), entries = await opfs();
      assert.deepEqual(passes, cancel ? [1, 2] : []);
      assert.deepEqual(entries, []);
      console.log(JSON.stringify({ format, sound, target, cancel, reject, aacSupported, state: await status.getAttribute('data-state'), text: await status.textContent(), passes, opfs: entries }));
      if (!retryAfterCancel) return;
      await page.evaluate(() => window.targetTrace.length = 0);
      await start.click();
    }
    await download.waitFor({ timeout: 30_000 });
    const passes = await passTrace();
    if (mode === 'target') assert.deepEqual(passes, expectPasses);
    else assert.deepEqual(passes, [], 'Legacy modes should not emit retry markers.');
    const entries = await opfs();
    assert.equal(entries.length, fault === 'memory' ? 0 : 1, 'Only the winner may retain one OPFS entry.');
    const dest = join(dir, ++seq + '.' + format);
    const [downloaded] = await Promise.all([page.waitForEvent('download'), download.click()]);
    assert.match(downloaded.suggestedFilename(), new RegExp('-compressed\\.' + format + '$'));
    await downloaded.saveAs(dest);
    const result = await inspect(dest, format, sound, source);
    const original = (await stat(source)).size;
    if (compact) assert.ok(result.bytes > original, 'Fixture must reproduce growth');
    if (!expectOvershoot && result.bytes >= original) {
      const message = await status.innerText();
      assert.match(message, lang === 'ru' ? /Размер не уменьшился/ : /No size reduction/);
      assert.doesNotMatch(message, /Done|Готово/i);
      assert.ok(message.includes(String(result.bytes)) && message.includes(String(original)));
      console.log(JSON.stringify({ mode, lang, message }));
    }
    const label = await page.locator('#video-compression-difference').textContent();
    if (mode === 'target') {
      assert.ok(label.includes('(' + result.bytes + ' / ' + target + ' B)'));
      const over = result.bytes > target;
      assert.equal(over, expectOvershoot, label);
      const message = await status.innerText();
      assert.equal(await status.getAttribute('data-state'), over ? 'error' : 'ready');
      if (over) {
        assert.match(message, lang === 'ru' ? /Лимит не достигнут/ : /Target not met/);
        assert.doesNotMatch(message, /Done|Готово/i);
        assert.ok(message.includes(String(result.bytes)) && message.includes(String(target)));
      }
      console.log(JSON.stringify({ target, message }));
      assert.match(label, over ? /Over target|Цель превышена/ : /Within target|В пределах цели/);
    } else assert.doesNotMatch(label, /target|цели/u);
    if (mode === 'target' && (expectOvershoot || cancel)) {
      await page.locator('#target-mb').fill('0.3');
      assert.equal(await status.getAttribute('data-state'), 'idle');
      assert.equal(await download.isVisible(), false);
    }
    const nextFormat = format === 'webm' ? 'mp4' : 'webm';
    await page.locator('#video-converter-format').selectOption(nextFormat);
    assert.equal(await download.isVisible(), false, 'Changing format must hide the old result.');
    console.log(JSON.stringify({ target, sound, mode, format, lang, fault, passes, ...result, label }));
  } finally {
    await context.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    assert.deepEqual(writes, []);
  }
}

try {
  assert.ok(await readdir(root), 'Build VIDEO first');
  ffmpeg([...src, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=3', ...configureVideo, '-c:a', 'libopus', '-shortest', toneSource]);
  ffmpeg(['-i', toneSource, '-c:v', 'copy', '-an', silentSource]);
  ffmpeg([...src, '-i', toneSource, '-map', '0:v', '-map', '1:a', ...configureVideo, '-b:v', '140k', '-c:a', 'copy', compactSource]);
  server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
      if (!path.startsWith(root + sep)) return res.writeHead(403).end();
      const payload = await readFile(path);
      res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream', 'Content-Length': payload.length, 'Cache-Control': 'no-store' }).end(payload);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
  console.log('Chromium ' + browser.version());
  for (const lang of ['en', 'ru']) await run({ mode: 'medium', lang, compact: true });
  await run({ target: 450_000, compact: true, expectPasses: [1] });
  await run({ target: 100_000, expectPasses: [1, 2] });
  await run({ target: 450_000, lang: 'ru', expectPasses: [1] });
  await run({ target: 100_000, cancel: true, retryAfterCancel: true, expectPasses: [1, 2] });
  await run({ target: 10_000, reject: true });
  await run({ target: 150_000, sound: false, expectPasses: [1] });
  await run({ target: 450_000, format: 'mp4', probeAac: true, expectPasses: [1] });
  await run({ target: 450_000, format: 'mp4', sound: false, expectPasses: [1] });
  await run({ target: 80_000, expectPasses: [1, 2], expectOvershoot: true });
  await run({ target: 80_000, lang: 'ru', expectPasses: [1, 2], expectOvershoot: true });
  await run({ target: 100_000, fault: 'memory', expectPasses: [1, 2] });
  await run({ target: 100_000, fault: 'second-encoder', expectPasses: [1, 2], expectOvershoot: true });
  for (const mode of ['low', 'medium', 'high']) await run({ mode });
} finally {
  await browser?.close();
  await new Promise(ok => server ? server.close(ok) : ok());
  await rm(dir, { recursive: true, force: true });
}

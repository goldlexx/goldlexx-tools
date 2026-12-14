import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';
import { chromium, firefox, webkit } from 'playwright';
import { bad, codecs, disguised, environment, fixture, inspect, longFile, makeFixtures, pcm, profiles, quality, work } from './oracle.mjs';

import { workingSet } from './memory.mjs';

const info = { ...environment(), assets: {}, runs: {} };
await makeFixtures();
const paths = ['/','/sw.js', ...(await readdir('dist/assets')).map(n => '/assets/' + n)];
const assets = new Map(await Promise.all(paths.map(async path => {
  const data = await readFile(path === '/' ? 'dist/index.html' : 'dist' + path);
  const gzip = gzipSync(data);
  info.assets[path] = { bytes: data.length, gzipBytes: gzip.length, sha256: createHash('sha256').update(data).digest('hex') };
  return [path, { data, gzip }];
})));
const traffic = [];
let throttle = false;
let deny = false;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const asset = assets.get(path);
  const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const body = zipped ? asset?.gzip : asset?.data;
  traffic.push({ path, method: req.method, bytes: body && !deny ? body.length : 0, contentLength: req.headers['content-length'] ?? null });
  if (deny || !asset || req.method !== 'GET') return res.writeHead(deny ? 503 : 404).end();
  res.writeHead(200, {
    'Content-Type': path === '/' ? 'text/html' : 'text/javascript',
    'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'",
    'Content-Length': body.length,
    ...(zipped ? { 'Content-Encoding': 'gzip' } : {}),
  });
  if (throttle) {
    await sleep(150);
    for (let offset = 0; offset < body.length && !res.destroyed; offset += 8000) {
      res.write(body.subarray(offset, offset + 8000));
      await sleep(100);
    }
    res.end();
  } else res.end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const installInput = page => page.evaluate(() => {
  document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true }));
});
async function setup(context) {
  const page = await context.newPage();
  await page.goto(origin);
  await page.waitForFunction(() => window.probe, null, { timeout: 10000 });
  await installInput(page);
  return page;
}

let sequence = 0;
async function execute(page, files, options) {
  const key = 'output-' + (++sequence) + '.' + options.format;
  await page.locator('input').setInputFiles(files);
  const before = traffic.length;
  const start = performance.now();
  try {
    const result = await page.evaluate(async opts => {
      const files = Array.from(document.querySelector('input').files);
      return window.probe.convert(files, opts);
    }, { key, ...options });
    if (options.verifyLong) {
      const tail = await page.evaluate(async key => {
        const file = await window.probe.file(key);
        const head = await file.slice(0, 12).text();
        const tail = new Uint8Array(await file.slice(-65536).arrayBuffer());
        return { head, tail: [...tail], bytes: file.size };
      }, key);
      const original = await readFile(files[0]);
      assert.equal(tail.head.slice(0, 4), 'RIFF');
      assert.ok(tail.bytes >= original.length && tail.bytes <= original.length + 64, 'long output byte count');
      assert.ok(Buffer.from(tail.tail).equals(original.subarray(-65536)));
      result.longTailExact = true;
    }
    const target = resolve(work, key);
    if (!options.noDownload) {
      const bytes = await page.evaluate(async key => {
        const file = await window.probe.file(key);
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = reject;
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(file);
        });
      }, key);
      await writeFile(target, Buffer.from(bytes, 'base64'));
    }
    return { ...result, target: options.noDownload ? undefined : target, traffic: traffic.slice(before) };
  } catch (error) {
    return { error: error.message.split('\n')[0], failureWallMs: performance.now() - start, traffic: traffic.slice(before) };
  } finally {
    await page.evaluate(key => window.probe.remove(key).catch(() => {}), key);
  }
}

function verify(target, format, expected) {
  const result = { probe: inspect(target, format, expected.channels, expected.duration, expected.rate) };
  if (expected.pcm) result.transformedPcmExact = true;
  if (expected.reference) result.quality = quality(target, expected.reference, expected.channels, expected.exact);
  if (expected.pcm) assert.ok(pcm(target).equals(expected.pcm), 'transformation changed PCM samples');
  if (expected.peak) {
    const samples = pcm(target);
    let peak = 0;
    for (let i = 0; i < samples.length; i += 2) peak = Math.max(peak, Math.abs(samples.readInt16LE(i)));
    assert.ok(Math.abs(peak - expected.peak) / expected.peak < 0.02, 'peak ' + peak + ', expected ' + expected.peak);
    result.peakS16 = peak;
  }
  return result;
}

async function run(browserType) {
  const browser = await browserType.launch();
  const context = await browser.newContext();
  const page = await setup(context);
  const rows = [];
  const label = browserType.name();
  const report = { version: browser.version(), userAgent: await page.evaluate(() => navigator.userAgent), rows };
  info.runs[label] = report;
  async function row(name, files, options, expected) {
    const result = await execute(page, files, options);
    const target = result.target;
    delete result.target;
    try {
      if (expected?.error) {
        assert.match(result.error ?? '', expected.error);
        result.expectedError = true;
      } else if (target && expected) Object.assign(result, verify(target, options.format, expected));
    } catch (error) {
      result.verificationError = error.message;
    }
    rows.push({ name, ...result });
    console.log(label, name, result.verificationError || result.error || Math.round(result.wallMs) + ' ms');
  }
  const wav = fixture('stereo', 'wav');
  const exact = { channels: 2, duration: 3, rate: 48000, reference: wav, exact: true };
  try {
    for (const [profile, [rate, channels]] of Object.entries(profiles)) {
      const source = fixture(profile, 'wav');
      for (const format of Object.keys(codecs)) {
        const outputRate = format === 'opus' ? 48000 : rate;
        const reference = fixture(profile, format);
        await row(profile + ' ' + format + ' -> wav', [reference], { format: 'wav' },
          { channels, duration: 3, rate: outputRate, reference, exact: ['wav', 'flac'].includes(format) });
        if (format !== 'wav') {
          await row(profile + ' wav -> ' + format, [source], { format },
            { channels, duration: 3, rate: outputRate, reference: rate === outputRate ? source : fixture('mono-resampled', 'wav'), exact: format === 'flac' });
        }
      }
    }
    await row('warm wav', [wav], { format: 'wav' }, exact);
    await row('audiojs wav cold', [wav], { format: 'wav', engine: 'audiojs' }, exact);
    await row('audiojs wav warm', [wav], { format: 'wav', engine: 'audiojs' }, exact);
    await row('VBR MP3 as .wav', [disguised], { format: 'wav' }, { ...exact, reference: disguised, exact: false });
    await row('corrupt WAV', [bad], { format: 'wav' }, { error: /invalid|audio|unsupported|end/i });
    await row('recovery after corrupt', [wav], { format: 'wav' }, exact);
    const sourcePcm = pcm(wav);
    await row('trim', [wav], { format: 'wav', start: 0.5, limit: 1.5 },
      { ...exact, reference: undefined, duration: 1, pcm: sourcePcm.subarray(96000, 288000) });
    await row('merge', [wav, wav], { format: 'wav' },
      { ...exact, reference: undefined, duration: 6, pcm: Buffer.concat([sourcePcm, sourcePcm]) });
    await row('normalize', [wav], { format: 'wav', normalize: true }, { ...exact, reference: undefined, peak: 26214 });
    let sourcePeak = 0;
    for (let i = 0; i < sourcePcm.length; i += 2) sourcePeak = Math.max(sourcePeak, Math.abs(sourcePcm.readInt16LE(i)));
    await row('gain', [wav], { format: 'wav', gain: 0.5 }, { ...exact, reference: undefined, peak: sourcePeak / 2 });
    await row('speed 2x', [wav], { format: 'wav', speed: 2 }, { ...exact, reference: undefined, rate: 96000, duration: 1.5, pcm: sourcePcm });
    await row('compress Opus 32 kbps', [wav], { format: 'opus', bitrate: 32000 },
      { ...exact, exact: false });
    await row('cancel after one second of PCM', [longFile], { format: 'wav', cancelAt: 1, noDownload: true },
      { error: /cancelled/ });
    await row('recovery after cancel', [wav], { format: 'wav' }, exact);
    const stopMemory = label === 'chromium' ? await workingSet(browser).catch(error => {
      report.memoryError = String(error);
    }) : undefined;
    try {
      const usesOpfs = rows.some(row => row.storage === 'opfs');
      await row('600s WAV', [longFile], { format: 'wav', noDownload: true, verifyLong: true },
        usesOpfs ? undefined : { error: /16 MiB output limit/ });
    } finally {
      if (stopMemory) report.longWorkingSet = await stopMemory().catch(error => {
        report.memoryError = String(error);
      });
    }
    if (rows.some(row => row.storage === 'opfs')) {
      await row('600s audiojs WAV', [longFile], { format: 'wav', engine: 'audiojs', noDownload: true, verifyLong: true });
    }
    const pack = [...new Set(['/', ...rows.flatMap(row => row.traffic.map(({ path }) => path)),
      ...paths.filter(path => /index-.*\.js$/.test(path))])];
    await page.evaluate(pack => window.probe.prepare(pack), pack);
    report.offlinePack = pack;
    const before = traffic.length;
    deny = true;
    await context.setOffline(true);
    try {
      await page.reload();
      await page.waitForFunction(() => window.probe, null, { timeout: 10000 });
      await installInput(page);
      await row('offline cold worker WAV', [wav], { format: 'wav' }, exact);
      if (rows.some(row => row.name === 'stereo wav -> flac' && row.probe)) {
        await row('offline FLAC extension', [wav], { format: 'flac' }, { ...exact, exact: true });
      }
    } catch (error) {
      report.offlineError = String(error);
    } finally {
      deny = false;
    }
    report.offlineServerRequests = traffic.slice(before);
    const slow = await browser.newContext();
    const beforeSlow = traffic.length;
    throttle = true;
    try {
      const slowPage = await setup(slow);
      report.throttled = await execute(slowPage, [wav], { format: 'flac', noDownload: true });
      report.throttled.pageAndWorkerTraffic = traffic.slice(beforeSlow);
    } finally {
      throttle = false;
      await slow.close();
    }
  } finally {
    await browser.close();
  }
}

try {
  const requested = process.argv.slice(2);
  for (const engine of [chromium, firefox, webkit].filter(b => !requested.length || requested.includes(b.name()))) {
    try {
      await run(engine);
    } catch (error) {
      console.error(engine.name(), error);
      info.runs[engine.name()] = { ...info.runs[engine.name()], fatal: String(error) };
    }
  }
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
info.unexpectedRequests = traffic.filter(req => req.method !== 'GET' || !assets.has(req.path) || req.contentLength);
await writeFile(resolve(work, 'observations.json'), JSON.stringify(info, null, 2) + '\n');

const mandatory = [
  'stereo wav -> wav', 'mono wav -> wav', 'warm wav', 'recovery after corrupt',
  'cancel after one second of PCM', 'recovery after cancel', '600s WAV', 'offline cold worker WAV',
  'audiojs wav cold', 'audiojs wav warm', 'stereo wav -> flac', 'trim', 'merge', 'normalize', 'gain', 'speed 2x',
];
for (const result of Object.values(info.runs)) {
  const passed = result.rows?.filter(row => !row.verificationError && (!row.error || row.expectedError)) ?? [];
  if (result.fatal || result.offlineError || result.offlineServerRequests?.length ||
      !mandatory.every(name => passed.some(row => row.name === name)) ||
      passed.some(row => !row.expectedError && (!row.dedicated || row.isolated || row.sab))) process.exitCode = 1;
}
if (info.unexpectedRequests.length) process.exitCode = 1;

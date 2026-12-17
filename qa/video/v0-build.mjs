import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const root = new URL('../../dist-video/', import.meta.url);
const pages = [
  ...['subtitles','watermark'].flatMap(route=>['','en/'].map(prefix=>[prefix+route+'/index.html',prefix?'en':'ru','https://video.goldlexx.ru/'+prefix+route+'/'])),
  ['index.html', 'ru', 'https://video.goldlexx.ru/'],
  ['en/index.html', 'en', 'https://video.goldlexx.ru/en/'],
  ['inspector/index.html', 'ru', 'https://video.goldlexx.ru/inspector/'],
  ['en/inspector/index.html', 'en', 'https://video.goldlexx.ru/en/inspector/'],
  ['converter/index.html', 'ru', 'https://video.goldlexx.ru/converter/'],
  ['en/converter/index.html', 'en', 'https://video.goldlexx.ru/en/converter/'],
  ['compressor/index.html', 'ru', 'https://video.goldlexx.ru/compressor/'],
  ['en/compressor/index.html', 'en', 'https://video.goldlexx.ru/en/compressor/'],
  ['trimmer/index.html', 'ru', 'https://video.goldlexx.ru/trimmer/'],
  ['en/trimmer/index.html', 'en', 'https://video.goldlexx.ru/en/trimmer/'],
  ['cropper/index.html', 'ru', 'https://video.goldlexx.ru/cropper/'],
  ['en/cropper/index.html', 'en', 'https://video.goldlexx.ru/en/cropper/'],
  ['resizer/index.html', 'ru', 'https://video.goldlexx.ru/resizer/'],
  ['en/resizer/index.html', 'en', 'https://video.goldlexx.ru/en/resizer/'],
  ['rotator/index.html', 'ru', 'https://video.goldlexx.ru/rotator/'],
  ['en/rotator/index.html', 'en', 'https://video.goldlexx.ru/en/rotator/'],
  ['mute/index.html', 'ru', 'https://video.goldlexx.ru/mute/'],
  ['en/mute/index.html', 'en', 'https://video.goldlexx.ru/en/mute/'],
  ['frames/index.html', 'ru', 'https://video.goldlexx.ru/frames/'],
  ['en/frames/index.html', 'en', 'https://video.goldlexx.ru/en/frames/'],
  ['video-to-gif/index.html', 'ru', 'https://video.goldlexx.ru/video-to-gif/'],
  ['en/video-to-gif/index.html', 'en', 'https://video.goldlexx.ru/en/video-to-gif/'],
  ['gif-to-video/index.html', 'ru', 'https://video.goldlexx.ru/gif-to-video/'],
  ['en/gif-to-video/index.html', 'en', 'https://video.goldlexx.ru/en/gif-to-video/'],
  ['reverse/index.html', 'ru', 'https://video.goldlexx.ru/reverse/'],
  ['en/reverse/index.html', 'en', 'https://video.goldlexx.ru/en/reverse/'],
  ['photo-to-video/index.html', 'ru', 'https://video.goldlexx.ru/photo-to-video/'],
  ['en/photo-to-video/index.html', 'en', 'https://video.goldlexx.ru/en/photo-to-video/'],
  ['loop/index.html', 'ru', 'https://video.goldlexx.ru/loop/'],
  ['en/loop/index.html', 'en', 'https://video.goldlexx.ru/en/loop/'],
  ['merge/index.html', 'ru', 'https://video.goldlexx.ru/merge/'],
  ['en/merge/index.html', 'en', 'https://video.goldlexx.ru/en/merge/'],
  ['speed/index.html', 'ru', 'https://video.goldlexx.ru/speed/'],
  ['en/speed/index.html', 'en', 'https://video.goldlexx.ru/en/speed/'],
  ['add-audio/index.html', 'ru', 'https://video.goldlexx.ru/add-audio/'],
  ['en/add-audio/index.html', 'en', 'https://video.goldlexx.ru/en/add-audio/'],
  ['split/index.html', 'ru', 'https://video.goldlexx.ru/split/'],
  ['en/split/index.html', 'en', 'https://video.goldlexx.ru/en/split/'],
];

for (const [path, lang, canonical] of pages) {
  const html = await readFile(new URL(path, root), 'utf8');
  assert.match(html, new RegExp('<html lang="' + lang + '"'));
  assert.match(html, /data-direction="video"/);
  assert.ok(html.includes('<link rel="canonical" href="' + canonical + '"'), 'Canonical missing for ' + path);
  assert.match(html, /name="robots" content="index,follow"/);
  assert.match(html, /hreflang="ru"/);
  assert.match(html, /hreflang="en"/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /media-src[^"]*blob:/);
  assert.doesNotMatch(html, /<!--VIDEO_|<!--AUDIO_/);
  assert.doesNotMatch(html, /ym\(|metrika|google-analytics/i);
}

for (const [prefix, lang] of [['', 'ru'], ['en/', 'en']]) {
  const target = 'https://audio.goldlexx.ru/' + prefix + 'extract/';
  for (const route of ['', 'converter/']) {
    const html = await readFile(new URL(prefix + route + 'index.html', root), 'utf8');
    assert.ok(html.includes('data-related-tool="audio-extract" href="' + target + '"'), 'Missing audio extraction link: ' + lang + ' ' + route);
  }
  const converter = await readFile(new URL(prefix + 'converter/index.html', root), 'utf8');
  assert.match(converter, /MOV, MKV, WebM/);
}

for (const prefix of ['', 'en/']) {
  const html = await readFile(new URL(prefix + 'index.html', root), 'utf8');
  assert.match(html, /class="container utility-home video-home"/);
  assert.match(html, /class="tool-card-grid"/);
  const actual = [...html.matchAll(/<a class="tool-card [^"]+"[^>]*href="([^"]+)"/g)].map(match => match[1]);
  const order = ['converter', 'video-to-gif', 'compressor', 'trimmer', 'cropper', 'gif-to-video', 'reverse', 'merge', 'speed', 'add-audio', 'resizer', 'subtitles', 'rotator', 'frames', 'watermark', 'mute', 'photo-to-video', 'split', 'loop', 'inspector'];
  assert.deepEqual(actual, ['https://audio.goldlexx.ru/' + prefix + 'extract/', ...order.map(route => '/' + prefix + route + '/')]);
}
const robots = await readFile(new URL('robots.txt', root), 'utf8');
assert.match(robots, /Allow: \//);
assert.match(robots, /sitemap\.xml/);
const sitemap = await readFile(new URL('sitemap.xml', root), 'utf8');
for (const [, , url] of pages) assert.ok(sitemap.includes('<loc>' + url + '</loc>'), 'Missing sitemap URL: ' + url);

const notices = await readFile(new URL('THIRD-PARTY-NOTICES.txt', root), 'utf8');
assert.match(notices, /Mediabunny 1\.66\.7/);
assert.match(notices, /MPL-2\.0/);
assert.match(notices, /Manrope font license/);

const info = JSON.parse(await readFile(new URL('build-info.json', root), 'utf8'));
assert.equal(info.direction, 'video');
assert.equal(info.production, true);
if (process.env.CI === 'true') assert.match(info.sourceSha, /^[a-f0-9]{40}$/i);
else assert.ok(info.sourceSha === 'local' || /^[a-f0-9]{40}$/i.test(info.sourceSha));
assert.equal(info.mediabunny, '1.66.7');

const worker = await readFile(new URL('sw.js', root), 'utf8');
assert.match(worker, /goldlexx-video-/);
assert.match(worker, /ASSET_HASHES/);
assert.match(worker, /crypto\.subtle\.digest/);
assert.doesNotMatch(worker, /blob:|FileReader|indexedDB/i);

await stat(new URL('assets/', root));
await assert.rejects(stat(new URL('pdf-engines/', root)), { code: 'ENOENT' }, 'VIDEO build must not ship stale PDF engines');
assert.ok((await readFile(new URL('404.html', root), 'utf8')).includes('noindex,nofollow'));
assert.equal(await (async () => { try { await stat(new URL('video.html', root)); return true; } catch { return false; } })(), false);

console.log('VIDEO V0 build checks passed: RU/EN routes, SEO, CSP, notices, provenance and offline shell.');

assert.match(notices, /gifenc v1\.0\.3/);
assert.match(notices, /Copyright \(c\) 2017 Matt DesLauriers/);

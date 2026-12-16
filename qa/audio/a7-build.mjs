import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
const origin='https://audio.goldlexx.ru';
const routes=['','convert/','compress/','extract/','trim/','ringtone/','split/','silence/','denoise/','equalizer/','pitch/','reverse/','record/','metadata/','merge/','volume/','speed/'];
const urls=[];
for(const lang of ['ru','en']){
  const prefix=lang==='en'?'en/':'';
  for(const route of routes){
    const path='/'+prefix+route;
    const html=await readFile(new URL(prefix+route+'index.html',dir),'utf8');
    assert.ok(html.includes('<meta name="robots" content="index,follow">'),path+' must be indexable');
    assert.ok(html.includes('<link rel="canonical" href="'+origin+path+'">'),path+' canonical');
    assert.ok(html.includes('hreflang="ru"')&&html.includes('hreflang="en"')&&html.includes('hreflang="x-default"'));
    assert.ok(html.includes('property="og:site_name" content="GOLDLEXX AUDIO TOOLS"'));
    assert.ok(html.includes('name="twitter:card" content="summary"'));
    assert.ok(html.includes('application/ld+json')&&html.includes('"@type":"WebApplication"'));
    assert.doesNotMatch(html,/noindex,nofollow|metrika|mc\.yandex|googletagmanager|google-analytics/);
    urls.push(origin+path);
  }
}
const homeRu=await readFile(new URL('index.html',dir),'utf8');
const homeEn=await readFile(new URL('en/index.html',dir),'utf8');
for(const html of [homeRu,homeEn]){
  assert.doesNotMatch(html,/audio-home__trust|audio-preview-note|Пять аудиоинструментов|Five audio tools/);
  assert.ok(html.includes('id="audio-categories"'));
  assert.doesNotMatch(html,/id="audio-search"|data-audio-search|class="cmd-search"/);
  assert.equal((html.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,16);
}
for(const path of ['trim/index.html','en/trim/index.html']){
  const html=await readFile(new URL(path,dir),'utf8');
  assert.ok(html.includes('class="subbar"'));
  assert.ok(html.includes('class="audio-converter-panel"'));
  assert.ok(html.includes('class="privacy-bar"'));
  assert.doesNotMatch(html,/audio-breadcrumb|audio-local-note|audio-workspace__heading/);
}
const robots=await readFile(new URL('robots.txt',dir),'utf8');
assert.ok(robots.includes('User-agent: *'));
assert.ok(robots.includes('Allow: /'));
assert.ok(robots.includes('Sitemap: '+origin+'/sitemap.xml'));
import { formats } from '../../src/format-links.ts';
for(const slug of Object.values(formats.audio).flat()) urls.push(origin+'/'+slug+'/',origin+'/en/'+slug+'/');
const sitemap=await readFile(new URL('sitemap.xml',dir),'utf8');
assert.equal((sitemap.match(/<url>/g)||[]).length,urls.length);
for(const url of urls)assert.ok(sitemap.includes('<loc>'+url+'</loc>'),'sitemap missing '+url);
assert.ok(sitemap.includes('hreflang="x-default"'));
const notFound=await readFile(new URL('404.html',dir),'utf8');
assert.ok(notFound.includes('noindex,nofollow'));
const worker=await readFile(new URL('sw.js',dir),'utf8');
assert.ok(worker.includes('goldlexx-audio-'));
assert.ok(worker.includes('crypto.subtle.digest'));
for(const path of ['/','/en/','/convert/','/en/convert/','/compress/','/en/compress/','/extract/','/en/extract/','/trim/','/en/trim/','/ringtone/','/en/ringtone/','/split/','/en/split/','/silence/','/en/silence/','/denoise/','/en/denoise/','/equalizer/','/en/equalizer/','/pitch/','/en/pitch/','/reverse/','/en/reverse/','/record/','/en/record/','/metadata/','/en/metadata/','/merge/','/en/merge/','/volume/','/en/volume/','/speed/','/en/speed/'])assert.ok(worker.includes('"'+path+'"'),'offline cache missing '+path);
assert.ok(worker.includes('skipWaiting'));
assert.ok(worker.includes('clients.claim'));
const app=await readFile(new URL('../../src/audio/app.ts',import.meta.url),'utf8');
assert.ok(app.includes('serviceWorker.register'));
const notices=await readFile(new URL('THIRD-PARTY-NOTICES.txt',dir),'utf8');
assert.ok(notices.includes('Mediabunny 1.66.7'));
assert.ok(notices.includes('@mediabunny/mp3-encoder 1.66.7')&&notices.includes('LAME 3.100'));
assert.ok(notices.includes('@mediabunny/flac-encoder 1.66.7')&&notices.includes('libFLAC'));
assert.ok(notices.includes('@mediabunny/aac-encoder 1.66.7')&&notices.includes('LGPL'));
assert.match(worker,/mediabunny-aac-encoder\.worker-[^\s"/]+\.js/);
assert.ok(worker.includes('AAC-ENCODER-BUILD.txt'));
for(const archive of ['AAC-ENCODER-SOURCES','AUDIO-RELINK']){
  for(const suffix of ['.tar.gz','.sha256'])assert.ok(notices.includes('/'+archive+suffix));
  assert.ok(!worker.includes(archive),'No source archive in offline cache');
}
assert.ok(notices.includes('lame-3.100.tar.gz')&&notices.includes('lame-bridge.c'));
assert.match(worker,/mediabunny-flac-encoder\.worker-[^\s"/]+\.js/);
assert.match(worker,/mediabunny-mp3-encoder\.worker-[^\s"/]+\.js/);
assert.ok(notices.includes('RNNoise 0.1')&&notices.includes('Redistribution and use in source and binary forms'));
assert.match(worker,/rnnoise-[^\s"/]+\.wasm/);
console.log('AUDIO A7 production sitemap, metadata, service worker and legal notices checks passed');

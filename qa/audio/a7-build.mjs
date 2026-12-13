import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
const origin='https://audio.goldlexx.ru';
const routes=['','convert/','trim/','merge/','volume/','speed/'];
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
const robots=await readFile(new URL('robots.txt',dir),'utf8');
assert.ok(robots.includes('User-agent: *'));
assert.ok(robots.includes('Allow: /'));
assert.ok(robots.includes('Sitemap: '+origin+'/sitemap.xml'));
const sitemap=await readFile(new URL('sitemap.xml',dir),'utf8');
assert.equal((sitemap.match(/<url>/g)||[]).length,12);
for(const url of urls)assert.ok(sitemap.includes('<loc>'+url+'</loc>'),'sitemap missing '+url);
assert.ok(sitemap.includes('hreflang="x-default"'));
const notFound=await readFile(new URL('404.html',dir),'utf8');
assert.ok(notFound.includes('noindex,nofollow'));
const worker=await readFile(new URL('sw.js',dir),'utf8');
assert.ok(worker.includes('goldlexx-audio-'));
assert.ok(worker.includes('crypto.subtle.digest'));
for(const path of ['/','/en/','/convert/','/en/convert/','/trim/','/en/trim/','/merge/','/en/merge/','/volume/','/en/volume/','/speed/','/en/speed/'])assert.ok(worker.includes('"'+path+'"'),'offline cache missing '+path);
assert.ok(worker.includes('skipWaiting'));
assert.ok(worker.includes('clients.claim'));
const app=await readFile(new URL('../../src/audio/app.ts',import.meta.url),'utf8');
assert.ok(app.includes('serviceWorker.register'));
const notices=await readFile(new URL('THIRD-PARTY-NOTICES.txt',dir),'utf8');
assert.ok(notices.includes('Mediabunny 1.66.7'));
console.log('AUDIO A7 production sitemap, metadata, service worker and legal notices checks passed');

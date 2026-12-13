import assert from 'node:assert/strict';
import { readFile,readdir,access } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
for(const [file,lang] of [['index.html','ru'],['en/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.equal((html.match(/data-audio-category=/g)||[]).length,6);
  assert.doesNotMatch(html,/data-document-tool=|metrika|mc\.yandex|<a(?=\s|>)[^>]*class="[^"]*audio-planned-card/);
  assert.match(html,/id="theme-toggle"/);
  assert.match(html,/id="audio-search"/);
}
assert.match(await readFile(new URL('robots.txt',dir),'utf8'),/Disallow: \//);
for(const path of ['audio.html','pdf-engines','sw.js','sitemap.xml'])await assert.rejects(access(new URL(path,dir)));
const assets=await readdir(new URL('assets/',dir));
assert.ok(assets.some(name=>name.endsWith('.js')));
assert.ok(!assets.some(name=>/\.wasm$|mediabunny|lame|flac-encoder|pdfjs|qpdf|libheif/i.test(name)));
console.log('Independent AUDIO preview output checks passed');

import assert from 'node:assert/strict';
import { readFile,readdir,access,stat } from 'node:fs/promises';
import {audioLandings} from '../../src/audio/landings.ts';
const dir=new URL('../../dist-audio/',import.meta.url);
for(const [file,lang] of [['index.html','ru'],['en/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.equal((html.match(/data-audio-category=/g)||[]).length,16);
  assert.match(html,/audio-active-card/);
  assert.doesNotMatch(html,/data-document-tool=|metrika|mc\.yandex/);
  assert.match(html,/id="theme-toggle"/);
  assert.match(html,/id="audio-categories"/);
  assert.doesNotMatch(html,/id="audio-search"|data-audio-search|class="cmd-search"/);
}
for(const [file,lang] of [['convert/index.html','ru'],['en/convert/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/data-audio-tool="convert"/);
  assert.match(html,/id="audio-file"/);
  assert.match(html,/id="audio-convert-run"/);
  assert.match(html,/id="audio-output-format"/);
  assert.match(html,/option value="mp3"/);
  assert.match(html,/option value="flac"/);
  assert.match(html,/option value="m4a"/);
  assert.match(html,/id="audio-mp3-bitrate"/);
  assert.match(html,/option value="320"/);
  assert.doesNotMatch(html,/metrika|mc\.yandex|data-document-tool=/);
}
for(const lang of ['ru','en']){
  const prefix=lang==='en'?'en/':'';
  const home=await readFile(new URL(prefix+'index.html',dir),'utf8');
  for(const item of audioLandings){
    const html=await readFile(new URL(prefix+item.slug+'/index.html',dir),'utf8');
    assert.ok(home.includes('/'+prefix+item.slug+'/'));
    assert.ok(html.includes('<title>'+item[lang].title+' — GOLDLEXX AUDIO</title>'));
    assert.ok(html.includes('data-audio-tool="'+item.tool+'"'));
    if(item.output==='mp3')assert.match(html,/option value="mp3" selected/);
    else assert.doesNotMatch(html,/option value="mp3" selected/);
    assert.ok(html.includes('href="/'+(lang==='en'?'':'en/')+item.slug+'/'));
    assert.match(html,/noindex,nofollow/);
    assert.doesNotMatch(html,/metrika|mc\.yandex|data-document-tool=/);
  }
}
assert.match(await readFile(new URL('robots.txt',dir),'utf8'),/Disallow: \//);
for(const path of ['audio.html','pdf-engines','sw.js','sitemap.xml'])await assert.rejects(access(new URL(path,dir)));
const assets=await readdir(new URL('assets/',dir));
assert.ok(assets.some(name=>name.endsWith('.js')));
const jsAssets=assets.filter(name=>name.endsWith('.js'));
const jsSizes=await Promise.all(jsAssets.map(async name=>(await stat(new URL('assets/'+name,dir))).size));
assert.ok(jsAssets.length>=3,'Worker, application and lazy engine chunks must be separate');
assert.ok(jsAssets.some((name,i)=>name.startsWith('worker-')&&jsSizes[i]<30*1024),'Worker bootstrap should remain small');
assert.ok(jsSizes.some(size=>size>300*1024),'Mediabunny engine must remain outside the initial application bundle');
assert.ok(assets.some(name=>/^rnnoise-.*\.wasm$/.test(name)),'RNNoise WASM is a local asset');
assert.ok(assets.some(name=>/mediabunny-aac-encoder\.worker-.*\.js$/.test(name)),'AAC worker must be local');
assert.ok(assets.some(name=>/mediabunny-flac-encoder\.worker-.*\.js$/.test(name)),'FLAC worker must be local');
assert.ok(assets.some(name=>/mediabunny-mp3-encoder\.worker-.*\.js$/.test(name)),'MP3 worker must be a local, separate asset');
assert.ok(!assets.some(name=>/pdfjs|qpdf|libheif/i.test(name)||(/\.wasm$/.test(name)&&!/^rnnoise-.*\.wasm$/.test(name))));
console.log('AUDIO A1 production-build structure checks passed');

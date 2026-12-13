import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
const routes=['convert','trim','merge','volume','speed'];
for(const [lang,prefix] of [['ru',''],['en','en/']]){
  const home=await readFile(new URL(prefix+'index.html',dir),'utf8');
  assert.match(home,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(home,/id="quick-header-nav"/);
  assert.match(home,/id="shared-footer-slot"/)===false;
  assert.match(home,/class="site-footer"/);
  assert.match(home,/id="tool-search-toggle"/);
  assert.equal((home.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,5);
  assert.match(home,lang==='ru'?/5 инструментов доступны/:/5 tools available/);
  assert.match(home,lang==='ru'?/В разработке/:/In development/);
  assert.match(home,/id="audio-reset-filters"/);
  for(const route of routes){
    const html=await readFile(new URL(prefix+route+'/index.html',dir),'utf8');
    assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
    assert.match(html,/noindex,nofollow/);
    assert.match(html,/Content-Security-Policy/);
    assert.match(html,new RegExp('data-audio-tool="'+route+'"'));
    assert.match(html,/class="site-header ecosystem-header"/);
    assert.match(html,/class="site-footer"/);
    assert.match(html,/class="audio-breadcrumb"/);
    assert.match(html,/class="audio-converter-panel"/);
    assert.match(html,/class="audio-local-note"/);
    assert.match(html,/id="tool-title"/);
    const targetLang=lang==='ru'?'en':'ru';
    const targetPath=(lang==='ru'?'/en/':'/')+route+'/';
    const switchPattern=new RegExp('<a class="lang-switch__btn" href="'+targetPath.replaceAll('/','\\\\/')+'" data-lang-switch="'+targetLang+'"');
    assert.match(html,switchPattern,'language switch must preserve the current tool route: '+route+' '+lang);
    assert.doesNotMatch(html,/undefined|NaN/);
    assert.doesNotMatch(html,/metrika|mc\\.yandex|data-document-tool=/);
  }
}
const css=await readFile(new URL('../../src/audio/audio.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/var\\(--(?:surface|surface-secondary|muted|text|danger)\\)/,'AUDIO CSS must use shared design tokens');
console.log('AUDIO A6 shared shell, RU/EN routes and design-token checks passed');

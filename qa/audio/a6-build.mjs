import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
const routes=['convert','compress','extract','trim','ringtone','split','silence','denoise','equalizer','pitch','reverse','record','metadata','merge','volume','speed'];
for(const [lang,prefix] of [['ru',''],['en','en/']]){
  const home=await readFile(new URL(prefix+'index.html',dir),'utf8');
  assert.match(home,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(home,/id="quick-header-nav"/);
  assert.doesNotMatch(home,/id="shared-footer-slot"/);
  assert.match(home,/class="site-footer"/);
  assert.match(home,/id="tool-search-toggle"/);
  assert.equal((home.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,16);
  assert.match(home,/class="action-ribbon"/);
  assert.match(home,/class="privacy-bar"/);
  assert.match(home,/class="u-faq home-faq"/);
  assert.doesNotMatch(home,/audio-home__trust|audio-preview-note|5 инструментов доступны|5 tools available/);
  assert.doesNotMatch(home,/audio-planned-card/);
  assert.match(home,/href="(?:\/en)?\/compress\/"/);
  for(const category of ['all','format','cut','sound','record'])assert.ok(home.includes('data-cat="'+category+'"'));
  for(const route of routes){
    const html=await readFile(new URL(prefix+route+'/index.html',dir),'utf8');
    assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
    assert.match(html,/noindex,nofollow/);
    assert.match(html,/Content-Security-Policy/);
    assert.match(html,new RegExp('data-audio-tool="'+route+'"'));
    assert.match(html,/class="site-header ecosystem-header"/);
    assert.match(html,/class="site-footer"/);
    assert.match(html,/class="subbar"/);
    assert.match(html,/class="audio-converter-panel"/);
    assert.match(html,/class="privacy-bar"/);
    assert.doesNotMatch(html,/audio-breadcrumb|audio-local-note|audio-workspace__heading/);
    assert.match(html,/id="tool-title"/);
    const targetLang=lang==='ru'?'en':'ru';
    const targetPath=(lang==='ru'?'/en/':'/')+route+'/';
    assert.ok(html.includes('<a class="lang-switch__btn" href="'+targetPath+'" data-lang-switch="'+targetLang+'"'),'language switch must preserve the current tool route: '+route+' '+lang);
    assert.doesNotMatch(html,/undefined|NaN/);
    assert.doesNotMatch(html,/metrika|mc\.yandex|data-document-tool=/);
  }
}
const css=await readFile(new URL('../../src/audio/audio.css',import.meta.url),'utf8');
assert.doesNotMatch(css,/var\(--(?:surface|surface-secondary|muted|text|danger)\)/,'AUDIO CSS must use shared design tokens');
console.log('AUDIO A6 shared shell, RU/EN routes and design-token checks passed');

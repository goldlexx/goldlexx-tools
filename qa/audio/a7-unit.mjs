import assert from 'node:assert/strict';
import { renderAudioHtml } from '../../src/audio/catalog.ts';
const template='<!doctype html><html lang="ru" data-theme="light" data-direction="audio"><head><!--AUDIO_HEAD--></head><body><a class="skip-link" href="#main-content"><!--AUDIO_SKIP--></a><div id="shared-header-slot"></div><main id="main-content"><!--AUDIO_CONTENT--></main><div id="shared-footer-slot"></div></body></html>';
const origin='https://audio.goldlexx.ru';
for(const lang of ['ru','en']){
  for(const route of [undefined,'convert','compress','extract','trim','ringtone','split','silence','denoise','equalizer','pitch','reverse','record','metadata','merge','volume','speed']){
    const html=renderAudioHtml(template,lang,'/',false,route,true,origin);
    const path=(lang==='en'?'/en/':'/')+(route?route+'/':'');
    assert.ok(html.includes('<meta name="robots" content="index,follow">'));
    assert.ok(html.includes('<link rel="canonical" href="'+origin+path+'">'));
    assert.ok(html.includes('hreflang="ru"')&&html.includes('hreflang="en"')&&html.includes('hreflang="x-default"'));
    assert.ok(html.includes('application/ld+json')&&html.includes('"@type":"WebApplication"'));
    assert.ok(!html.includes('noindex,nofollow'));
  }
  const preview=renderAudioHtml(template,lang,'/');
  assert.ok(preview.includes('<meta name="robots" content="noindex,nofollow">'));
  assert.ok(!preview.includes('rel="canonical"'));
  const notFound=renderAudioHtml(template,lang,'/',true,undefined,true,origin);
  assert.ok(notFound.includes('<meta name="robots" content="noindex,nofollow">'));
  assert.ok(!notFound.includes('rel="canonical"'));
}
assert.throws(()=>renderAudioHtml(template,'ru','/',false,undefined,true),/SITE_ORIGIN/);
for(const lang of ['ru','en']){
  const home=renderAudioHtml(template,lang,'/');
  assert.ok(home.includes('class="action-ribbon"'));
  assert.ok(home.includes('class="privacy-bar"'));
  assert.ok(home.includes('class="u-faq home-faq"'));
  assert.doesNotMatch(home,/audio-home__trust|audio-preview-note|Пять аудиоинструментов|Five audio tools/);
  assert.ok(home.includes('<div class="directory-toolbar"><div class="cat-tabs" id="audio-categories"'));
  assert.doesNotMatch(home,/id="audio-search"|data-audio-search|class="cmd-search"/);
  assert.equal((home.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,16);
  const tool=renderAudioHtml(template,lang,'/',false,'trim');
  assert.ok(tool.includes('class="subbar"'));
  assert.ok(tool.includes('class="btn btn--ghost btn--sm"'));
  assert.ok(tool.includes('class="audio-converter-panel"'));
  assert.ok(tool.includes('class="privacy-bar"'));
  assert.doesNotMatch(tool,/audio-breadcrumb|audio-local-note|audio-workspace__heading/);
}

console.log('AUDIO A7 production SEO and preview noindex unit checks passed');

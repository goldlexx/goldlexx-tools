import assert from 'node:assert/strict';
import { renderAudioHtml } from '../../src/audio/catalog.ts';
const template='<!doctype html><html lang="ru" data-theme="light" data-direction="audio"><head><!--AUDIO_HEAD--></head><body><a class="skip-link" href="#main-content"><!--AUDIO_SKIP--></a><div id="shared-header-slot"></div><main id="main-content"><!--AUDIO_CONTENT--></main><div id="shared-footer-slot"></div></body></html>';
const origin='https://audio.goldlexx.ru';
for(const lang of ['ru','en']){
  for(const route of [undefined,'convert','trim','merge','volume','speed']){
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
console.log('AUDIO A7 production SEO and preview noindex unit checks passed');

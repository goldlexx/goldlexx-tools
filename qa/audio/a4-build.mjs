import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
for(const [file,lang] of [['volume/index.html','ru'],['en/volume/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/data-audio-tool="volume"/);
  assert.match(html,/id="audio-volume-gain"/);
  assert.match(html,/id="audio-volume-mode-normalize"/);
  assert.match(html,/id="audio-volume-target"/);
  assert.match(html,/id="audio-volume-protect"/);
  assert.match(html,/id="audio-volume-run"/);
  assert.match(html,/id="audio-volume-download"/);
  assert.doesNotMatch(html,/metrika|mc\\.yandex|data-document-tool=/);
}
for(const [file,lang] of [['index.html','ru'],['en/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.equal((html.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,14);
  assert.match(html,lang==='ru'?/Громкость аудио/:/Audio volume/);
  assert.ok(html.includes('volume/'),'catalog must link to the volume tool route');
  assert.ok(html.includes('speed/'),'catalog must link to the speed tool route');
}
console.log('AUDIO A4 static route checks passed');

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
for(const [file,lang] of [['trim/index.html','ru'],['en/trim/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/data-audio-tool="trim"/);
  assert.match(html,/id="audio-trim-start"/);
  assert.match(html,/id="audio-trim-end"/);
  assert.match(html,/id="audio-fade-in"/);
  assert.match(html,/id="audio-fade-out"/);
  assert.match(html,/id="audio-trim-run"/);
  assert.match(html,/id="audio-trim-download"/);
  assert.doesNotMatch(html,/metrika|mc\\.yandex|data-document-tool=/);
}
for(const [file,lang] of [['index.html','ru'],['en/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.equal((html.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,11);
  assert.match(html,lang==='ru'?/Обрезка аудио/:/Trim audio/);
  assert.ok(html.includes('trim/'),'catalog must link to the trim tool route');
  assert.ok(html.includes('merge/'),'catalog must link to the merge tool route');
  assert.ok(html.includes('volume/'),'catalog must link to the volume tool route');
  assert.ok(html.includes('speed/'),'catalog must link to the speed tool route');
}
console.log('AUDIO A2 static route checks passed');

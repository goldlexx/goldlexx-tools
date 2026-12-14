import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const dir=new URL('../../dist-audio/',import.meta.url);
for(const [file,lang] of [['speed/index.html','ru'],['en/speed/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.match(html,new RegExp('<html lang="'+lang+'"[^>]*data-direction="audio"'));
  assert.match(html,/noindex,nofollow/);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/data-audio-tool="speed"/);
  assert.match(html,/id="audio-speed-value"/);
  assert.match(html,/id="audio-speed-run"/);
  assert.match(html,/id="audio-speed-preview"/);
  assert.match(html,/id="audio-speed-download"/);
  assert.match(html,/data-speed-preset="0.75"/);
  assert.match(html,/pitch-preservation|сохранени[ея] высоты тона/i);
  assert.doesNotMatch(html,/metrika|mc\\.yandex|data-document-tool=/);
}
for(const [file,lang] of [['index.html','ru'],['en/index.html','en']]){
  const html=await readFile(new URL(file,dir),'utf8');
  assert.equal((html.match(/class="tool-card compact-tile audio-active-card"/g)||[]).length,16);
  assert.match(html,lang==='ru'?/Скорость аудио/:/Audio speed/);
  assert.ok(html.includes('speed/'),'catalog must link to the speed tool route');
}
console.log('AUDIO A5 static route checks passed');

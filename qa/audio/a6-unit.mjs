import assert from 'node:assert/strict';
import { audioTools, audioToolPath } from '../../src/audio/registry.ts';
import { searchTools, searchResultLink } from '../../src/ui/tool-search.ts';

const active=audioTools.filter(tool=>tool.route);
assert.equal(active.length,5,'A1-A5 must remain five active tools');
assert.equal(audioTools.filter(tool=>!tool.route).length,1,'compression stays clearly planned');
for(const route of ['convert','trim','merge','volume','speed']){
  assert.equal(audioToolPath(route,'ru'),'/'+route+'/');
  assert.equal(audioToolPath(route,'en'),'/en/'+route+'/');
}
const all=searchTools('ru','/','', 'audio');
assert.deepEqual(all.filter(item=>item.direction==='audio').map(item=>item.id).sort(),active.map(item=>item.id).sort());
assert.ok(!all.some(item=>item.id==='audio-compress'),'planned tools must not appear as working global-search results');
const speed=searchTools('ru','/','скорость','audio');
assert.equal(speed.length,1);
assert.equal(speed[0].id,'audio-speed');
assert.equal(speed[0].href,'/speed/');
assert.match(searchResultLink(speed[0],'ru'),/data-tool-kind="audio"/);
assert.match(searchResultLink(speed[0],'ru'),/href="\/speed\/"/);
const trim=searchTools('en','/','trim','audio');
assert.ok(trim.some(item=>item.id==='audio-trim'&&item.href==='/en/trim/'));
const merge=searchTools('ru','/','объединить','audio');
assert.ok(merge.some(item=>item.id==='audio-merge'));
console.log('AUDIO A6 shared navigation and search unit checks passed');

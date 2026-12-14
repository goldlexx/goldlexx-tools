import assert from 'node:assert/strict';
import { audioTools, audioToolPath } from '../../src/audio/registry.ts';
import { searchTools, searchResultLink } from '../../src/ui/tool-search.ts';

const active=audioTools.filter(tool=>tool.route);
assert.equal(active.length,16,'sixteen implemented audio tools');
assert.equal(audioTools.filter(tool=>!tool.route).length,0,'all current catalog entries are implemented');
for(const route of ['convert','compress','extract','trim','ringtone','split','silence','denoise','equalizer','pitch','reverse','record','metadata','merge','volume','speed']){
  assert.equal(audioToolPath(route,'ru'),'/'+route+'/');
  assert.equal(audioToolPath(route,'en'),'/en/'+route+'/');
}
const all=searchTools('ru','/','', 'audio');
assert.deepEqual(all.filter(item=>item.direction==='audio').map(item=>item.id).sort(),active.map(item=>item.id).sort());
assert.ok(all.some(item=>item.id==='audio-compress'&&item.href==='/compress/'));
assert.ok(all.some(item=>item.id==='audio-split'&&item.href==='/split/'));
assert.ok(all.some(item=>item.id==='audio-silence'&&item.href==='/silence/'));
assert.ok(all.some(item=>item.id==='audio-denoise'&&item.href==='/denoise/'));
assert.ok(all.some(item=>item.id==='audio-equalizer'&&item.href==='/equalizer/'));
assert.ok(all.some(item=>item.id==='audio-pitch'&&item.href==='/pitch/'));
assert.ok(all.some(item=>item.id==='audio-reverse'&&item.href==='/reverse/'));
assert.ok(all.some(item=>item.id==='audio-record'&&item.href==='/record/'));
assert.ok(all.some(item=>item.id==='audio-metadata'&&item.href==='/metadata/'));
assert.ok(all.some(item=>item.id==='audio-ringtone'&&item.href==='/ringtone/'));
assert.ok(all.some(item=>item.id==='audio-extract'&&item.href==='/extract/'));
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

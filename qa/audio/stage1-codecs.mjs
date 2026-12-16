// Run from the repository root after building dist-audio.
// --release additionally requires the archive from scripts/audio-aac-sources.sh.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const notices = readFileSync('dist-audio/THIRD-PARTY-NOTICES.txt','utf8');
for (const [codec,revision,digest] of [
  ['aac','60a2818f76dcd1fee3155b1791304af104a0fc1b','d4e60010ff12b0ebc1c06e6866b1183542b36498396e6a1a1f94d992b5c0d968'],
  ['flac','3f1ecff843dd1b8c07fbb5f59425a4ec71fe4f6c','8edfe2bd841e97cf2b012cf49062027f7eb93d5babd9a56e81d08d9dda981b43']
]) {
  const name='@mediabunny/'+codec+'-encoder', pkg='node_modules/'+name;
  const meta=JSON.parse(readFileSync(pkg+'/package.json','utf8'));
  assert.equal(meta.version,'1.66.7');
  assert.equal(meta.license,'MPL-2.0');
  assert.ok(notices.includes(name+' '+meta.version));
  assert.ok(readFileSync(pkg+'/README.md','utf8').includes(revision));
  const worker='mediabunny-'+codec+'-encoder.worker';
  const built=readdirSync('dist-audio/assets').filter(f=>f.startsWith(worker+'-')&&f.endsWith('.js'));
  assert.equal(built.length,1);
  assert.equal(sha(pkg+'/dist/bundles/'+worker+'.js'),digest);
  assert.equal(sha('dist-audio/assets/'+built[0]),digest);
  console.log(name,meta.version,revision,digest);
}
if(process.argv.includes('--release')){
  execFileSync('sha256sum',['-c','AAC-ENCODER-SOURCES.sha256'],{cwd:'dist-audio',stdio:'inherit'});
  const list=execFileSync('tar',['-tzf','dist-audio/AAC-ENCODER-SOURCES.tar.gz'],{maxBuffer:16*1024**2}).toString().split('\n');
  for(const entry of ['ffmpeg/libavcodec/aacenc.c','mediabunny/packages/aac-encoder/src/bridge.c','npm-aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1','BUILD-INSTRUCTIONS.md'])
    assert.ok(list.includes('./'+entry));
}

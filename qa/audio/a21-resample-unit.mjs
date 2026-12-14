import assert from 'node:assert/strict';
import {StreamingResampler,encodedSampleRate} from '../../src/audio/resample.ts';
function run(rate,target,channels,frames,signal,chunkSize){
  const resampler=new StreamingResampler(rate,target,channels),blocks=[];
  for(let i=0;i<frames;i+=chunkSize){
    const count=Math.min(chunkSize,frames-i),data=new Float32Array(count*channels);
    for(let n=0;n<count;n++)for(let ch=0;ch<channels;ch++)data[n*channels+ch]=signal(i+n,ch);
    for(const block of resampler.push(data)){assert.ok(block.length<=2048*channels);blocks.push(block);}
    assert.ok(resampler.retainedFrames<=65,'retained history must remain bounded');
  }
  for(const block of resampler.finish())blocks.push(block);
  assert.equal(resampler.retainedFrames,0);
  const out=new Float32Array(blocks.reduce((n,b)=>n+b.length,0));let pos=0;for(const b of blocks){out.set(b,pos);pos+=b.length;}
  assert.equal(out.length,Math.round(frames*target/rate)*channels);return out;
}
for(const rate of [8000,11025,12000,16000,22050,24000,32000,44100,88200,96000]){
  const tone=(n,ch)=>ch===0?.3*Math.sin(n*2*Math.PI*440/rate):0;
  const a=run(rate,48000,2,rate,tone,997),b=run(rate,48000,2,rate,tone,7777);
  assert.deepEqual(a,b,'chunk boundaries must not change output');
  let error=0;for(let i=200;i<47800;i++){error+=(a[i*2]-.3*Math.sin(i*2*Math.PI*440/48000))**2;assert.equal(a[i*2+1],0);}
  assert.ok(Math.sqrt(error/47600)<.002,'tone accuracy '+rate);
}
const high=run(96000,48000,1,96000,n=>.5*Math.sin(n*2*Math.PI*30000/96000),2048);
let power=0;for(let i=200;i<47800;i++)power+=high[i]**2;
assert.ok(Math.sqrt(power/47600)<.005,'30 kHz must be suppressed before downsampling');
assert.equal(encodedSampleRate('flac',96000),96000);
assert.equal(encodedSampleRate('mp3',96000),48000);
assert.equal(encodedSampleRate('opus',44100),48000);
console.log('A21 resampler: duration, phase, bounded history, channel isolation, chunk invariance and anti-aliasing passed');

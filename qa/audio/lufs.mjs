import {integratedMeter} from '../../src/audio/lufs.ts';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
for(const rate of [44100,48000]) for(const ch of [1,2]) {
 for(const hz of [40,1000,8000]) {
 const data=Float32Array.from({length:rate*ch*6},(_,i)=>Math.sin(Math.floor(i/ch)*Math.PI*2*hz/rate)*(i%ch?0.65:1)*[0,0.00005,0.01,0.25,0.15,0.001][Math.floor(i/ch/rate)]);
 const m=integratedMeter(rate,ch);
 for(let i=0;i<data.length;i+=257*ch)m.add(data.subarray(i,i+257*ch));
 const ref=spawnSync('ffmpeg',['-f','f32le','-ar',String(rate),'-ac',String(ch),'-i','-','-af','ebur128','-f','null','-'],{input:data}).stderr.toString();
 const expected=Number(ref.match(/Integrated loudness:\s*I:\s*([-.\d]+)/)[1]);
 console.log(rate,ch,hz,expected,m.read());
 assert(Math.abs(expected-m.read())<0.11);
 }
 for(const amp of [0,0.00001,0.4]) {
 const m=integratedMeter(rate,ch);
 m.add(Float32Array.from({length:ch*(amp===0.4?rate*.4-1:rate)},(_,i)=>Math.sin(i)*amp));
 assert.equal(m.read(),null);
 }
}

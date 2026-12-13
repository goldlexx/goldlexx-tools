import assert from 'node:assert/strict';
import { StreamingWsola } from '../../src/audio/wsola.ts';
const rate=48000,frequency=440;
function sine(frames:number,channels=1){
  const data=new Float32Array(frames*channels);
  for(let frame=0;frame<frames;frame++){
    const value=0.65*Math.sin(2*Math.PI*frequency*frame/rate);
    for(let channel=0;channel<channels;channel++)data[frame*channels+channel]=value;
  }
  return data;
}
function render(speed:number,frames=rate){
  const processor=new StreamingWsola(rate,1,speed,frames);
  const chunks:Float32Array[]=[];
  const source=sine(frames);
  for(let offset=0;offset<frames;offset+=2048){
    const count=Math.min(2048,frames-offset);
    chunks.push(...processor.push(source.subarray(offset,offset+count),count));
  }
  chunks.push(...processor.finish(frames));
  const output=new Float32Array(chunks.reduce((sum,chunk)=>sum+chunk.length,0));
  let offset=0;for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.length;}
  return output;
}
function estimateFrequency(data:Float32Array){
  const start=Math.floor(rate*0.1),end=Math.min(data.length,Math.floor(rate*0.9));
  let crossings=0;
  for(let index=start+1;index<end;index++)if(data[index-1]<=0&&data[index]>0)crossings++;
  return crossings*rate/(end-start);
}
for(const speed of [0.5,0.75,1.5,2]){
  const output=render(speed);
  const expected=Math.round(rate/speed);
  assert.equal(output.length,expected,'output duration must follow playback speed '+speed);
  const measured=estimateFrequency(output);
  assert.ok(Math.abs(measured-frequency)<5,'pitch should remain near 440 Hz at '+speed+'x; measured '+measured);
  assert.ok(output.every(Number.isFinite),'output must contain finite samples');
}
const stereoProcessor=new StreamingWsola(rate,2,1.25,rate);
const stereo=sine(rate,2);
const stereoChunks=[...stereoProcessor.push(stereo,rate),...stereoProcessor.finish(rate)];
assert.equal(stereoChunks.reduce((sum,chunk)=>sum+chunk.length/2,0),Math.round(rate/1.25));
console.log('AUDIO A5 WSOLA pitch and duration checks passed');

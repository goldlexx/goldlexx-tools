import './a14-unit.mjs';
import assert from 'node:assert/strict';
import { checkInputSize, checkBaselineWav, checkConversionProfile, checkConversionOutputProfile, checkOutputSize, outputByteLimit, wavPcm16Bytes, safeAudioBaseName, pcmFrameCountForDuration, isSupportedPcmRate, MiB } from '../../src/audio/limits.ts';
import { SilenceRemover, validSilenceOptions } from '../../src/audio/silence-math.ts';
import { AudioEqualizer, validEqGains } from '../../src/audio/equalizer.ts';
import { splitRanges } from '../../src/audio/split-ranges.ts';
import { acquireAudioResultLock, readOpfsFile, cleanupJobFiles, cleanupStaleAudioTempFiles } from '../../src/audio/opfs-results.ts';
import { AudioDispatcher } from '../../src/audio/dispatcher.ts';
import { audioCategories, audioTools } from '../../src/audio/registry.ts';
assert.equal(audioTools.length,16);
assert.equal(new Set(audioTools.map(t=>t.id)).size,16);
assert.deepEqual(Object.keys(audioCategories),['all','format','cut','sound','record']);
assert.deepEqual(Object.fromEntries(['format','cut','sound','record'].map(category=>[category,audioTools.filter(tool=>tool.category===category).length])),{format:3,cut:5,sound:6,record:2});
assert.equal(new Set(audioTools.map(tool=>tool.icon)).size,16,'every audio catalog card must have a unique icon');
assert.equal(checkInputSize(1),null);
assert.equal(checkInputSize(128*MiB),null);
assert.equal(checkInputSize(128*MiB+1),'limits');
assert.equal(checkInputSize(0),'input-invalid');
assert.equal(checkInputSize(NaN),'input-invalid');
assert.equal(wavPcm16Bytes(28_800_000,2),115_200_044);
const exactBoundaryFrames=33_554_421;
for(const sampleRate of [88_200,96_000]){
  const exactBoundaryDuration=exactBoundaryFrames/sampleRate;
  const product=exactBoundaryDuration*sampleRate;
  assert.ok(product>exactBoundaryFrames&&product-exactBoundaryFrames<1e-7,`the ${sampleRate} Hz fixture must reproduce the floating-point overrun`);
  assert.equal(pcmFrameCountForDuration(exactBoundaryDuration,sampleRate),exactBoundaryFrames);
  assert.equal(wavPcm16Bytes(exactBoundaryFrames,2),128*MiB);
  for(const delta of [-1,0,1]){
    const frames=exactBoundaryFrames+delta;
    const durationSeconds=frames/sampleRate;
    assert.equal(pcmFrameCountForDuration(durationSeconds,sampleRate),frames,`${sampleRate} Hz frame delta ${delta}`);
    assert.equal(checkBaselineWav({durationSeconds,sampleRate,channels:2},'opfs'),delta===1?'limits':null,`${sampleRate} Hz WAV boundary delta ${delta}`);
    assert.equal(wavPcm16Bytes(pcmFrameCountForDuration(durationSeconds,sampleRate),2),128*MiB+delta*4);
  }
}
assert.equal(checkConversionProfile({durationSeconds:20*60,sampleRate:48_000,channels:2}),null,'a long compressed source may be valid when the selected encoded output fits');
assert.equal(checkConversionOutputProfile({durationSeconds:20*60,sampleRate:48_000,channels:2},'opfs','compressed'),null,'compressed conversion must not be rejected by the PCM-WAV duration ceiling');
assert.equal(checkConversionOutputProfile({durationSeconds:20*60,sampleRate:48_000,channels:2},'opfs','wav'),'limits','the same profile must not be accepted as a 20-minute PCM WAV');
assert.equal(outputByteLimit('opfs'),128*MiB);
assert.equal(outputByteLimit('buffer'),16*MiB);
assert.equal(checkOutputSize(128*MiB,'opfs'),null);
assert.equal(checkOutputSize(128*MiB+1,'opfs'),'limits');
assert.equal(checkOutputSize(16*MiB,'buffer'),null);
assert.equal(checkOutputSize(16*MiB+1,'buffer'),'limits');
assert.equal(pcmFrameCountForDuration(1.00001,48_000),48_001);
assert.equal(isSupportedPcmRate(192_000),true);
assert.equal(checkBaselineWav({durationSeconds:1,sampleRate:192_000,channels:2},'opfs'),null);
assert.throws(()=>pcmFrameCountForDuration(-1,48_000),RangeError);
assert.throws(()=>wavPcm16Bytes(Infinity,2),RangeError);
assert.throws(()=>wavPcm16Bytes(1,3),RangeError);
assert.equal(safeAudioBaseName('voice recording.mp3'),'voice-recording');
assert.equal(safeAudioBaseName('../../bad name.wav'),'bad-name');
assert.equal(safeAudioBaseName('.wav'),'audio');
const p={durationSeconds:600,sampleRate:48000,channels:2};
assert.equal(checkBaselineWav(p,'opfs'),null);
assert.equal(checkBaselineWav({...p,durationSeconds:601},'opfs'),'limits');
assert.equal(checkBaselineWav(p,'buffer'),'limits');
assert.equal(checkBaselineWav({...p,durationSeconds:60},'buffer'),null);
assert.equal(checkInputSize(11*MiB),null,'an 11 MiB source remains within the input limit');
assert.equal(checkBaselineWav({durationSeconds:30.04,sampleRate:96000,channels:2},'buffer'),null,'an approximately 11 MiB, 30.04 second stereo WAV fits the fallback duration and size limits');
assert.equal(checkBaselineWav({durationSeconds:60.07,sampleRate:48000,channels:2},'buffer'),'limits','a 60.07 second WAV is rejected by the 60 second fallback limit');
assert.equal(checkBaselineWav({...p,sampleRate:96000},'opfs'),'limits');
for(const sampleRate of [8000,11025,12000,16000,22050,24000,32000,44100,48000,88200,96000,192000])for(const channels of [1,2])assert.equal(checkBaselineWav({durationSeconds:1,sampleRate,channels},'buffer'),null);
assert.equal(checkBaselineWav({...p,sampleRate:12345},'opfs'),'codec-unavailable');
assert.equal(checkBaselineWav({...p,channels:6},'opfs'),'codec-unavailable');
assert.equal(checkBaselineWav({...p,durationSeconds:NaN},'opfs'),'input-invalid');
console.log('AUDIO A1 unit checks passed');

assert.deepEqual(splitRanges(2,48000,'count',2),[{start:0,end:1},{start:1,end:2}]);
assert.deepEqual(splitRanges(2,48000,'duration',.75),[{start:0,end:.75},{start:.75,end:1.5},{start:1.5,end:2}]);
assert.equal(splitRanges(2,48000,'count',21).length,0);
assert.equal(splitRanges(2,48000,'duration',0).length,0);
assert.equal(splitRanges(2,48000,'duration',3).length,0);

assert.equal(validSilenceOptions(-40,.5),true);
assert.equal(validSilenceOptions(-100,.5),false);
assert.equal(validSilenceOptions(-40,0),false);
const silenceFixture=new Float32Array(48000*2);
silenceFixture.fill(.2,0,12000);silenceFixture.fill(.2,36000,48000);
silenceFixture.fill(.2,48000,96000);
const silenceTest=new SilenceRemover(48000,1,-40,.5);
const blocks=[silenceTest.push(silenceFixture.subarray(0,12345)),silenceTest.push(silenceFixture.subarray(12345)),silenceTest.finish()];
assert.equal(blocks.reduce((n,x)=>n+x.length,0),76800);
assert.equal(blocks.reduce((n,x)=>n+x.filter(v=>v>.1).length,0),72000);
const stereo=new SilenceRemover(48000,2,-40,.5);
const oneSide=new Float32Array(48000*2);for(let i=1;i<oneSide.length;i+=2)oneSide[i]=.2;
assert.equal(stereo.push(oneSide).length+stereo.finish().length,oneSide.length);
const short=new SilenceRemover(48000,1,-40,.5);
assert.equal(short.push(new Float32Array(4800)).length+short.finish().length,4800);

assert.equal(validEqGains([0,0,0,0,0]),true);
assert.equal(validEqGains([13,0,0,0,0]),false);
assert.equal(validEqGains([0,0,0,NaN,0]),false);
const eqInput=Float32Array.from({length:48000},(_,i)=>.05*Math.sin(2*Math.PI*80*i/48000));
const eqFlat=new AudioEqualizer(48000,1,[0,0,0,0,0]);
assert.deepEqual(eqFlat.push(eqInput.slice()),eqInput);
const boosted=new AudioEqualizer(48000,1,[8,0,0,0,0]).push(eqInput.slice());
const rmsEq=x=>Math.sqrt(x.subarray(24000).reduce((s,v)=>s+v*v,0)/24000);
assert.ok(rmsEq(boosted)/rmsEq(eqInput)>2.4&&rmsEq(boosted)/rmsEq(eqInput)<2.6);
const cut=new AudioEqualizer(48000,1,[-8,0,0,0,0]).push(eqInput.slice());
assert.ok(rmsEq(cut)/rmsEq(eqInput)>.38&&rmsEq(cut)/rmsEq(eqInput)<.42);
const eqStereo=new Float32Array(96000);for(let i=0;i<48000;i++)eqStereo[i*2]=eqInput[i];
const stereoEq=new AudioEqualizer(48000,2,[8,4,0,0,0]);
const chunksEq=[stereoEq.push(eqStereo.slice(0,4802)),stereoEq.push(eqStereo.slice(4802))];
assert.ok(chunksEq.every(chunk=>chunk.every((v,i)=>i%2===0||v===0)));
assert.ok(new AudioEqualizer(44100,1,[12,12,12,12,12]).push(Float32Array.from({length:44100},(_,i)=>.99*Math.sin(2*Math.PI*250*i/44100))).every(v=>Number.isFinite(v)&&Math.abs(v)<1));

import {reverseFrames} from '../../src/audio/reverse.ts';
assert.deepEqual([...reverseFrames(new Float32Array([1,2,3]),1)],[3,2,1]);
assert.deepEqual([...reverseFrames(new Float32Array([1,2,3,4,5,6]),2)],[5,6,3,4,1,2]);
assert.deepEqual([...reverseFrames(new Float32Array([1,2]),2)],[1,2]);
assert.throws(()=>reverseFrames(new Float32Array(3),2),RangeError);

import {recordingExtension,formatRecordingTime} from '../../src/audio/recorder.ts';
assert.equal(recordingExtension('audio/webm;codecs=opus'),'webm');
assert.equal(recordingExtension('audio/ogg;codecs=opus'),'ogg');
assert.equal(recordingExtension('audio/mp4;codecs=mp4a.40.2'),'m4a');
assert.equal(recordingExtension('video/webm'),null);
assert.equal(formatRecordingTime(65.8),'01:05');
assert.equal(formatRecordingTime(600),'10:00');


const previousNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator');
const heldResultLocks=new Set();
const lockTails=new Map();
const resultLockPrefix='goldlexx-audio-result:';
const cleanupKey='job-00000000-0000-4000-8000-000000000004.wav';
let resolveCleanupQueued;
const cleanupQueued=new Promise(resolve=>{resolveCleanupQueued=resolve;});
const staleKey='job-00000000-0000-4000-8000-000000000001.wav';
const smallKey='job-00000000-0000-4000-8000-000000000002.wav';
const largeKey='job-00000000-0000-4000-8000-000000000003.wav';
const smallBlob=new Blob([new Uint8Array(45)],{type:'audio/wav'});
const largeBlob=new Blob([new Uint8Array(16*MiB+1)],{type:'audio/wav'});
const opfsFiles=new Map([
  [staleKey,{blob:new Blob([Uint8Array.of(1)],{type:'audio/wav'}),lastModified:0}],
  [smallKey,{blob:smallBlob,lastModified:0}],
  [largeKey,{blob:largeBlob,lastModified:0}],
  ['job-00000000-0000-4000-8000-000000000004.wav',{blob:new Blob([Uint8Array.of(9)],{type:'audio/wav'}),lastModified:Date.now()}],
]);
const opfsDirectory={
  async getFileHandle(key){
    const entry=opfsFiles.get(key);
    if(!entry)throw new DOMException('Missing OPFS file','NotFoundError');
    return {async getFile(){
      assert.ok(heldResultLocks.has(resultLockPrefix+key),'result lock must be acquired before reading the OPFS snapshot');
      return entry.blob;
    }};
  },
  async removeEntry(key){
    assert.ok(heldResultLocks.has(resultLockPrefix+key),'OPFS entry removal must happen while its result lock is held');
    if(!opfsFiles.delete(key))throw new DOMException('Missing OPFS file','NotFoundError');
  },
  async *entries(){
    for(const [key,entry] of opfsFiles)yield [key,{kind:'file',getFile:async()=>({lastModified:entry.lastModified})}];
  },
};
try{
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{
    storage:{getDirectory:async()=>({getDirectoryHandle:async()=>opfsDirectory})},
    locks:{request:async(name,options,callback)=>{
      if(options.ifAvailable&&lockTails.has(name))return callback(null);
      if(name===resultLockPrefix+cleanupKey&&!options.ifAvailable&&lockTails.has(name))resolveCleanupQueued();
      const previous=lockTails.get(name)??Promise.resolve();
      let releaseGate;
      const gate=new Promise(resolve=>{releaseGate=resolve;});
      const tail=previous.then(()=>gate);
      lockTails.set(name,tail);
      await previous;
      assert.equal(heldResultLocks.has(name),false,'unexpected duplicate result lock');
      heldResultLocks.add(name);
      try{return await callback({name});}
      finally{
        heldResultLocks.delete(name);
        releaseGate();
        if(lockTails.get(name)===tail)lockTails.delete(name);
      }
    }},
  }});
  const small=await readOpfsFile(smallKey);
  assert.equal(small.storage,'buffer','small OPFS outputs must be materialized before unlinking');
  assert.equal(small.file.size,smallBlob.size);
  assert.equal(opfsFiles.has(smallKey),false,'small OPFS files must be removed after materialization');
  assert.equal(heldResultLocks.has(resultLockPrefix+smallKey),false,'small result locks must be released after materialization');

  const large=await readOpfsFile(largeKey);
  const largeLock=resultLockPrefix+largeKey;
  assert.equal(large.storage,'opfs','large outputs must remain on disk instead of being copied into RAM');
  assert.equal(large.file.size,largeBlob.size);
  assert.equal(heldResultLocks.has(largeLock),true,'large result locks must remain held while a result is in use');
  await cleanupStaleAudioTempFiles(30*60*1000);
  assert.equal(opfsFiles.has(largeKey),true,'stale cleanup must not remove an actively locked result');
  assert.equal(opfsFiles.has(staleKey),false,'stale cleanup must still remove an unrelated orphan file');
  await large.cleanup();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(heldResultLocks.has(largeLock),false,'clearing a large result must release its cross-tab lock');
  assert.equal(opfsFiles.has(largeKey),false,'clearing a large result must remove its OPFS file');

  const cleanupLock=await acquireAudioResultLock(cleanupKey);
  const pendingCleanup=cleanupJobFiles('00000000-0000-4000-8000-000000000004');
  await cleanupQueued;
  assert.equal(opfsFiles.has(cleanupKey),true,'error cleanup must wait for an active result reader instead of deleting its file');
  cleanupLock();
  await pendingCleanup;
  assert.equal(opfsFiles.has(cleanupKey),false,'error cleanup must remove the file after the active reader releases its lock');

  let dispatcherErrorKey='';
  class BrokenResultWorker{
    onmessage=null;onerror=null;onmessageerror=null;
    postMessage(request){
      if(request.type==='cancel')return;
      dispatcherErrorKey='job-'+request.jobId+'.wav';
      opfsFiles.set(dispatcherErrorKey,{blob:{size:16*MiB+1,get type(){throw new Error('simulated OPFS snapshot metadata failure');},lastModified:Date.now()},lastModified:Date.now()});
      queueMicrotask(()=>this.onmessage?.({data:{
        type:'complete',jobId:request.jobId,fileName:'broken.wav',bytes:16*MiB+1,durationSeconds:1,
        sampleRate:48000,channels:2,mime:'audio/wav',output:{kind:'opfs',key:dispatcherErrorKey},
      }}));
    }
    terminate(){}
  }
  const dispatcher=new AudioDispatcher(()=>new BrokenResultWorker());
  await assert.rejects(
    dispatcher.convertToWav(new Blob([Uint8Array.of(1)])),
    error=>error.code==='quota',
    'a failure while validating a large OPFS result must reject with a recoverable quota error',
  );
  assert.equal(opfsFiles.has(dispatcherErrorKey),false,'dispatcher error handling must remove the OPFS file');
  assert.equal(heldResultLocks.size,0,'dispatcher error handling must release the OPFS reader lock before job cleanup');
  dispatcher.dispose();
}finally{
  if(previousNavigator)Object.defineProperty(globalThis,'navigator',previousNavigator);
  else delete globalThis.navigator;
}

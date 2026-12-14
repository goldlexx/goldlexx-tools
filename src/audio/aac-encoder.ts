import { canEncodeAudio } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import workerUrl from '../../node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js?url';
export async function enableAacEncoder(config:{sampleRate:number;numberOfChannels:number;bitrate:number}){
  if(await canEncodeAudio('aac',config))return true;
  (globalThis as unknown as Record<symbol,unknown>)[Symbol.for('@mediabunny/aac-encoder:workerUrl')]=new URL(workerUrl,globalThis.location.href).href;
  registerAacEncoder();
  return canEncodeAudio('aac',config);
}

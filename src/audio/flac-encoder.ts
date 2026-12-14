import { canEncodeAudio, QUALITY_HIGH } from 'mediabunny';
import { registerFlacEncoder } from '@mediabunny/flac-encoder';
import workerUrl from '../../node_modules/@mediabunny/flac-encoder/dist/bundles/mediabunny-flac-encoder.worker.js?url';
export async function enableFlacEncoder(profile:{sampleRate:number;numberOfChannels:number}){
  const config={...profile,bitrate:QUALITY_HIGH};
  if(await canEncodeAudio('flac',config))return true;
  (globalThis as unknown as Record<symbol,unknown>)[Symbol.for('@mediabunny/flac-encoder:workerUrl')]=new URL(workerUrl,globalThis.location.href).href;
  registerFlacEncoder();
  return canEncodeAudio('flac',config);
}

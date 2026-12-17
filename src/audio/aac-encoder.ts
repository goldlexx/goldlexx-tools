import { canEncodeAudio } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import workerUrl from '../../node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js?url';
export async function enableAacEncoder(config:{sampleRate:number;numberOfChannels:number;bitrate:number}){
  // Native AAC support is not proof of a complete flush: on WebKit GTK the
  // final tone is missing despite increasing PTS and a plausible duration.
  // Use the same pinned, locally served AAC-LC encoder for M4A and M4R as on
  // browsers without native AAC. Do not guess priming from the user agent.
  (globalThis as unknown as Record<symbol,unknown>)[Symbol.for('@mediabunny/aac-encoder:workerUrl')]=new URL(workerUrl,globalThis.location.href).href;
  registerAacEncoder();
  return canEncodeAudio('aac',config);
}

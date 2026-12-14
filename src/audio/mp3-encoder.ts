import { canEncodeAudio } from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import workerUrl from '../../node_modules/@mediabunny/mp3-encoder/dist/bundles/mediabunny-mp3-encoder.worker.js?url';

// Use the separately hosted, same-origin worker instead of a blob worker.
// The encoder is imported only for an MP3 conversion.
export async function enableMp3Encoder(config: {sampleRate:number;numberOfChannels:number;bitrate:number}) {
  // Use the same LAME CBR encoder in every browser: native WebKit can ignore the selected target bitrate.
  (globalThis as unknown as Record<symbol, unknown>)[Symbol.for('@mediabunny/mp3-encoder:workerUrl')] =
    new URL(workerUrl, globalThis.location.href).href;
  registerMp3Encoder();
  return canEncodeAudio('mp3',config);
}

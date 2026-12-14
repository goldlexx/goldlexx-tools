import { decoder } from '@audio/decode-wav';
import wav from '@audio/encode-wav';

const inputBlock = 64 * 1024;
const headerLimit = 1024 * 1024;

export async function convert([file], options, write, progress) {
  const started = performance.now();
  const dec = decoder();
  let encoder, sampleRate, frames = 0, position = 0, maxBlockBytes = 0, firstWriteMs;
  let decodeMs = 0, encodeMs = 0;
  const append = data => {
    if (!data.length) return;
    firstWriteMs ??= performance.now() - started;
    write(data, position);
    position += data.length;
  };
  try {
    for (let offset = 0; offset < file.size; offset += inputBlock) {
      const input = new Uint8Array(await file.slice(offset, offset + inputBlock).arrayBuffer());
      const decoding = performance.now();
      const chunk = dec.decode(input);
      decodeMs += performance.now() - decoding;
      const frameCount = chunk.channelData[0]?.length ?? 0;
      if (!frameCount) {
        if (!encoder && offset >= headerLimit) throw new Error('audiojs WAV header limit exceeded');
        continue;
      }
      sampleRate ??= chunk.sampleRate;
      encoder ??= await wav({ sampleRate, bitDepth: 16, stream: true });
      const encoding = performance.now();
      append(encoder.encode(chunk.channelData));
      encodeMs += performance.now() - encoding;
      frames += frameCount;
      maxBlockBytes = Math.max(maxBlockBytes, frameCount * chunk.channelData.length * 4);
      progress(frames / sampleRate);
    }
    if (!encoder) throw new Error('no audio samples');
    const finalizing = performance.now();
    append(encoder.flush());
    const header = encoder.head();
    if (header) write(header, 0);
    encodeMs += performance.now() - finalizing;
    return { frames, sampleRate, maxBlockBytes, decodeMs, encodeMs, firstWriteMs };
  } finally {
    dec.free();
    encoder?.free();
  }
}

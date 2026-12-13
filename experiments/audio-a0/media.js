import {
  AudioSample, AudioSampleSink, AudioSampleSource, BlobSource, FlacOutputFormat, Input, FLAC,
  MP3, MP4, Mp3OutputFormat, Mp4OutputFormat, OGG, OggOutputFormat, Output, Quality, StreamTarget,
  WAVE, WavOutputFormat, canEncodeAudio,
} from 'mediabunny';

const formats = {
  wav: [WavOutputFormat, 'pcm-s16'],
  mp3: [Mp3OutputFormat, 'mp3'],
  flac: [FlacOutputFormat, 'flac'],
  vorbis: [OggOutputFormat, 'vorbis'],
  opus: [OggOutputFormat, 'opus'],
  m4a: [Mp4OutputFormat, 'aac'],
};

export async function convert(files, options, write, progress) {
  const { format, gain = 1, speed = 1, limit, start = 0, normalize = false, extension = true } = options;
  const [OutputFormat, codec] = formats[format];
  const bitrate = options.bitrate ?? new Quality('high');
  const initStart = performance.now();
  if (extension && !(await canEncodeAudio(codec))) {
    if (codec === 'mp3') (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
    if (codec === 'flac') (await import('@mediabunny/flac-encoder')).registerFlacEncoder();
  }

  const inputs = files.map(file => new Input({
    source: new BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats: [WAVE, MP3, FLAC, OGG, MP4],
  }));
  let output;
  let maxBlockBytes = 0;
  let frames = 0;
  let peak = 0;
  let decodeMs = 0;
  let encodeMs = 0;
  let firstWriteMs;
  try {
    const tracks = [];
    for (const input of inputs) {
      const track = await input.getPrimaryAudioTrack();
      if (!track || !await track.canDecode()) throw new Error('no decodable audio track');
      tracks.push(track);
    }
    const numberOfChannels = await tracks[0].getNumberOfChannels();
    const originalRate = await tracks[0].getSampleRate();
    for (const track of tracks) {
      if (await track.getSampleRate() !== originalRate || await track.getNumberOfChannels() !== numberOfChannels) {
        throw new Error('prototype requires matching sample rates and channel counts');
      }
    }
    const sampleRate = originalRate * speed;
    if (!await canEncodeAudio(codec, { sampleRate, numberOfChannels, bitrate })) {
      throw new Error('unsupported encoder: ' + codec);
    }
    const decode = async (consume, measured) => {
      for (const track of tracks) {
        const iterator = new AudioSampleSink(track).samples(start, limit)[Symbol.asyncIterator]();
        try {
          while (true) {
            const waiting = performance.now();
            const { value: sample, done } = await iterator.next();
            if (measured) decodeMs += performance.now() - waiting;
            if (done) break;
            try {
              const offset = Math.max(0, Math.round((start - sample.timestamp) * originalRate));
              const end = limit === undefined ? sample.numberOfFrames :
                Math.min(sample.numberOfFrames, Math.round((limit - sample.timestamp) * originalRate));
              const count = end - offset;
              if (count <= 0) continue;
              const data = new Float32Array(count * numberOfChannels);
              sample.copyTo(data, { format: 'f32', planeIndex: 0, frameOffset: offset, frameCount: count });
              maxBlockBytes = Math.max(maxBlockBytes, data.byteLength);
              await consume(data, count);
            } finally {
              sample.close();
            }
          }
        } finally {
          await iterator.return();
        }
      }
    };

    if (normalize) await decode(data => {
      for (const value of data) peak = Math.max(peak, Math.abs(value));
    }, false);
    const multiplier = gain * (normalize && peak > 0 ? 0.8 / peak : 1);
    output = new Output({
      format: format === 'm4a' ? new OutputFormat({ fastStart: 'fragmented' }) : new OutputFormat(),
      target: new StreamTarget(new WritableStream({ write({ data, position }) {
        firstWriteMs ??= performance.now() - initStart;
        write(data, position);
      } })),
    });
    const source = new AudioSampleSource({ codec, bitrate });
    output.addAudioTrack(source);
    await output.start();
    const initMs = performance.now() - initStart;
    await decode(async (data, count) => {
      if (multiplier !== 1) {
        for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, data[i] * multiplier));
      }
      const block = new AudioSample({ data, format: 'f32', numberOfChannels, sampleRate, timestamp: frames / sampleRate });
      try {
        const started = performance.now();
        await source.add(block);
        encodeMs += performance.now() - started;
      } finally {
        block.close();
      }
      frames += count;
      progress(frames / sampleRate);
    }, true);
    if (!frames) throw new Error('empty decode');
    source.close();
    const finalizing = performance.now();
    await output.finalize();
    encodeMs += performance.now() - finalizing;
    return { frames, sampleRate, numberOfChannels, maxBlockBytes, firstWriteMs, initMs, decodeMs, encodeMs, peak };
  } catch (error) {
    if (output && output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally {
    for (const input of inputs) input.dispose();
  }
}

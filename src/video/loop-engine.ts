import type { VideoConversionResult, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';
import { convertVideo } from './conversion-engine.ts';
import { releaseVideoOutput } from './output-storage.ts';

export async function loopVideo(file: File, formatId: VideoOutputFormatId, repetitions: number, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  if (!file.size || !['mp4', 'webm'].includes(formatId)) throw new VideoEngineError('input-invalid');
  if (file.size > 32 * 1024 ** 2 || !Number.isInteger(repetitions) || repetitions < 2 || repetitions > 10) throw new VideoEngineError('limits');
  abort();
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  const makeInput = (source: File) => new media.Input({ source: new media.BlobSource(source, { maxCacheSize: 4 * 1024 ** 2 }), formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS] });
  let input = makeInput(file);
  let intermediate: VideoConversionResult | undefined;
  let output: InstanceType<typeof media.Output> | undefined;
  let success = false, overLimit = false;
  const cancel = () => { input.dispose(); if (output) void output.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  const inspect = async () => {
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    const [videos, audios, all] = await Promise.all([input.getVideoTracks(), input.getAudioTracks(), input.getTracks()]);
    if (videos.length !== 1 || audios.length > 1 || all.length !== videos.length + audios.length) throw new VideoEngineError('tracks-unavailable');
    const video = videos[0], audio = audios[0];
    const [first, end, videoCodec, audioCodec] = await Promise.all([input.getFirstTimestamp(all), input.computeDuration(all), video.getCodec(), audio?.getCodec() ?? Promise.resolve(null)]);
    const duration = end - first;
    if (!Number.isFinite(duration) || duration <= 0 || !videoCodec || (audio && !audioCodec)) throw new VideoEngineError('input-invalid');
    if (duration * repetitions > 120.001) throw new VideoEngineError('limits');
    return { video, audio, first, duration, videoCodec, audioCodec };
  };
  try {
    abort();
    progress({ phase: 'probe' });
    let info = await inspect();
    const format = formatId === 'mp4' ? new media.Mp4OutputFormat() : new media.WebMOutputFormat();
    const compatible = () => format.getSupportedVideoCodecs().includes(info.videoCodec) && (!info.audioCodec || format.getSupportedAudioCodecs().includes(info.audioCodec));
    let offset = 0;
    if (!compatible()) {
      // Normalize only if necessary. The existing converter owns temporary OPFS cleanup.
      input.dispose();
      intermediate = await convertVideo(file, formatId, signal, value => progress({ ...value, value: value.value === undefined ? undefined : value.value * 0.4 }));
      abort();
      if (intermediate.size > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
      input = makeInput(intermediate.file);
      info = await inspect();
      if (!compatible()) throw new VideoEngineError('codec-unavailable');
      offset = 0.4;
    }
    const { video, audio, first, duration, videoCodec, audioCodec } = info;
    const [vc, ac, matrix, transparent] = await Promise.all([video.getDecoderConfig(), audio?.getDecoderConfig() ?? Promise.resolve(null), video.getTransformationMatrix(), video.canBeTransparent()]);
    if (!vc || (audio && !ac)) throw new VideoEngineError('codec-unavailable');
    const vs = new media.EncodedPacketSink(video);
    const firstVideoPacket = await vs.getFirstPacket({ verifyKeyPackets: true });
    if (!firstVideoPacket || firstVideoPacket.type !== 'key') throw new VideoEngineError('input-invalid');
    abort();
    const target = new media.BufferTarget();
    output = new media.Output({ format, target });
    const videoSource = new media.EncodedVideoPacketSource(videoCodec);
    const audioSource = audioCodec ? new media.EncodedAudioPacketSource(audioCodec) : undefined;
    output.addVideoTrack(videoSource, { transformationMatrix: matrix, canBeTransparent: transparent, decoderConfig: vc });
    if (audioSource && ac) output.addAudioTrack(audioSource, { decoderConfig: ac });
    target.on('write', ({ end }) => { if (end > 64 * 1024 ** 2 && !overLimit) { overLimit = true; void output?.cancel().catch(() => undefined); } });
    await output.start();
    const copyVideo = async () => {
      for (let repeat = 0; repeat < repetitions; repeat++) {
        let count = 0;
        for await (const packet of vs.packets(undefined, undefined, { verifyKeyPackets: true })) {
          abort();
          if (overLimit) throw new VideoEngineError('output-limit');
          const timestamp = Math.max(0, packet.timestamp - first + repeat * duration);
          await videoSource.add(packet.clone({ timestamp, sequenceNumber: -1 }), count++ === 0 && repeat === 0 ? { decoderConfig: vc } : undefined);
        }
        if (!count) throw new VideoEngineError('input-invalid');
        progress({ phase: 'convert', value: offset + (1 - offset) * (repeat + 1) / repetitions });
      }
      videoSource.close();
    };
    const copyAudio = async () => {
      if (!audio || !audioSource || !ac) return;
      const sink = new media.EncodedPacketSink(audio);
      for (let repeat = 0; repeat < repetitions; repeat++) {
        let count = 0;
        for await (const packet of sink.packets()) {
          abort();
          if (overLimit) throw new VideoEngineError('output-limit');
          const timestamp = Math.max(0, packet.timestamp - first + repeat * duration);
          await audioSource.add(packet.clone({ timestamp, sequenceNumber: -1 }), count++ === 0 && repeat === 0 ? { decoderConfig: ac } : undefined);
        }
        if (!count) throw new VideoEngineError('input-invalid');
      }
      audioSource.close();
    };
    await Promise.all([copyVideo(), copyAudio()]);
    abort();
    progress({ phase: 'finalize', value: 1 });
    await output.finalize();
    abort();
    if (overLimit || (target.buffer?.byteLength ?? 0) > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
    if (!target.buffer?.byteLength) throw new VideoEngineError('conversion-failed');
    const name = (file.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video') + '-loop-' + repetitions + format.fileExtension;
    const result = new File([target.buffer], name, { type: format.mimeType });
    success = true;
    return { file: result, fileName: name, format: formatId, mimeType: format.mimeType, videoCodec, audioCodec, size: result.size };
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (overLimit) throw new VideoEngineError('output-limit');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('conversion-failed');
  } finally {
    signal.removeEventListener('abort', cancel);
    input.dispose();
    if (!success) await output?.cancel().catch(() => undefined);
    await releaseVideoOutput(intermediate?.temporaryEntry);
  }
}

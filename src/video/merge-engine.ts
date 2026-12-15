import type { SoundOptions, SpeedOptions, MergeOptions, VideoConversionResult, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { VideoEngineError } from './engine.ts';

export function mergeVideos(files: File[], formatId: VideoOutputFormatId, options: MergeOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  return renderClips(files, formatId, options, signal, progress);
}

export function changeVideoSpeed(file: File, formatId: VideoOutputFormatId, options: SpeedOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  return renderClips([file], formatId, { width: 0, height: 0, fit: 'contain' }, signal, progress, options);
}

export function addVideoSound(file: File, audio: File, formatId: VideoOutputFormatId, options: SoundOptions, signal: AbortSignal, progress: (value: VideoProgress) => void): Promise<VideoConversionResult> {
  return renderClips([file], formatId, { width: 0, height: 0, fit: 'contain' }, signal, progress, undefined, { file: audio, options });
}

async function renderClips(files: File[], formatId: VideoOutputFormatId, options: MergeOptions, signal: AbortSignal, progress: (value: VideoProgress) => void, speed?: SpeedOptions, sound?: { file: File; options: SoundOptions }): Promise<VideoConversionResult> {
  const abort = () => { if (signal.aborted) throw new VideoEngineError('cancelled'); };
  const single = Boolean(speed || sound);
  if (files.length < (single ? 1 : 2) || files.length > (single ? 1 : 10) || files.some(file => !file.size || file.size > 32 * 1024 ** 2) || files.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 ** 2) throw new VideoEngineError('limits');
  let { width, height } = options;
  const { fit } = options;
  const factor = speed?.factor ?? 1;
  if (speed && (![0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4].includes(factor) || typeof speed.mute !== 'boolean')) throw new VideoEngineError('input-invalid');
  if (sound && (!sound.file.size || sound.file.size > 32 * 1024 ** 2)) throw new VideoEngineError('limits');
  if (sound && (!['replace', 'mix'].includes(sound.options.mode) || ![sound.options.volume, sound.options.originalVolume].every(n => Number.isFinite(n) && n >= 0 && n <= 1))) throw new VideoEngineError('input-invalid');
  if ((!single && !['1280x720', '720x1280', '1080x1080', '1920x1080', '1080x1920'].includes(width + 'x' + height)) || !['contain', 'cover'].includes(fit) || !['mp4', 'webm'].includes(formatId)) throw new VideoEngineError('input-invalid');
  abort();
  progress({ phase: 'engine' });
  const media = await import('mediabunny').catch(() => { throw new VideoEngineError('engine-load'); });
  abort();
  const inputs: InstanceType<typeof media.Input>[] = [];
  let output: InstanceType<typeof media.Output> | undefined;
  let success = false, overLimit = false, stopped = false;
  const dispose = () => { for (const input of inputs) input.dispose(); };
  const cancel = () => { stopped = true; dispose(); if (output) void output.cancel().catch(() => undefined); };
  const check = () => { abort(); if (overLimit) throw new VideoEngineError('output-limit'); if (stopped) throw new VideoEngineError('conversion-failed'); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    progress({ phase: 'probe' });
    const fps = 24, rate = 48000, channels = 2;
    const clips: { video: InstanceType<typeof media.InputVideoTrack>; audio?: InstanceType<typeof media.InputAudioTrack>; first: number; duration: number; count: number }[] = [];
    let totalFrames = 0;
    for (const file of files) {
      check();
      const input = new media.Input({ source: new media.BlobSource(file, { maxCacheSize: 2 * 1024 ** 2 }), formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS] });
      inputs.push(input);
      if (!await input.canRead()) throw new VideoEngineError('input-invalid');
      const [videos, audios] = await Promise.all([input.getVideoTracks(), input.getAudioTracks()]);
      if (videos.length !== 1 || audios.length > 1) throw new VideoEngineError('tracks-unavailable');
      const video = videos[0], audio = speed?.mute || sound?.options.mode === 'replace' ? undefined : audios[0];
      const [w, h, first, end, decodable] = await Promise.all([video.getDisplayWidth(), video.getDisplayHeight(), video.getFirstTimestamp(), video.computeDuration(), video.canDecode()]);
      if (!decodable) throw new VideoEngineError('codec-unavailable');
      if (!w || !h || w > 8192 || h > 8192 || w * h > 4096 * 2160) throw new VideoEngineError('limits');
      if (single) {
        const scale = Math.min(1, 1920 / Math.max(w, h), Math.sqrt(1920 * 1080 / (w * h)));
        width = Math.max(2, Math.floor(w * scale / 2) * 2); height = Math.max(2, Math.floor(h * scale / 2) * 2);
      }
      if (audio) {
        const n = await audio.getNumberOfChannels();
        if (n < 1 || n > 2) throw new VideoEngineError('tracks-unavailable');
        if (!await audio.canDecode()) throw new VideoEngineError('codec-unavailable');
      }
      const duration = end - first;
      if (!Number.isFinite(duration) || duration <= 0) throw new VideoEngineError('input-invalid');
      const count = Math.max(1, Math.ceil(duration / factor * fps - 1e-8));
      totalFrames += count;
      if (totalFrames > 120 * fps) throw new VideoEngineError('limits');
      clips.push({ video, audio, first, duration, count });
    }
    let addedTrack: InstanceType<typeof media.InputAudioTrack> | undefined;
    if (sound) {
      const input = new media.Input({ source: new media.BlobSource(sound.file, { maxCacheSize: 2 * 1024 ** 2 }), formats: [media.MP3, media.WAVE, media.OGG, media.FLAC, media.ADTS, media.MP4, media.QTFF, media.WEBM, media.MATROSKA] });
      inputs.push(input);
      if (!await input.canRead()) throw new VideoEngineError('input-invalid');
      const tracks = await input.getAudioTracks();
      if (tracks.length !== 1) throw new VideoEngineError('tracks-unavailable');
      addedTrack = tracks[0];
      const n = await addedTrack.getNumberOfChannels();
      if (n < 1 || n > 2) throw new VideoEngineError('tracks-unavailable');
      if (!await addedTrack.canDecode()) throw new VideoEngineError('codec-unavailable');
    }
    progress({ phase: 'capabilities' });
    const videoCandidates: ('avc' | 'vp9' | 'vp8')[] = formatId === 'mp4' ? ['avc'] : ['vp9', 'vp8'];
    const audioCandidates: ('aac' | 'opus' | 'vorbis')[] = formatId === 'mp4' ? ['aac'] : ['opus', 'vorbis'];
    const codec = (await media.getEncodableVideoCodecs(videoCandidates, { width, height, frameRate: fps }))[0];
    const hasAudio = Boolean(addedTrack) || clips.some(clip => clip.audio);
    const audioCodec = hasAudio ? (await media.getEncodableAudioCodecs(audioCandidates, { numberOfChannels: channels, sampleRate: rate }))[0] : null;
    if (!codec || (hasAudio && !audioCodec)) throw new VideoEngineError('codec-unavailable');
    check();
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new VideoEngineError('conversion-failed');
    const format = formatId === 'mp4' ? new media.Mp4OutputFormat() : new media.WebMOutputFormat();
    const target = new media.BufferTarget();
    output = new media.Output({ format, target });
    const videoSource = new media.CanvasSource(canvas, { codec, bitrate: media.QUALITY_MEDIUM });
    const audioSource = audioCodec ? new media.AudioSampleSource({ codec: audioCodec, bitrate: 128000 }) : undefined;
    output.addVideoTrack(videoSource);
    if (audioSource) output.addAudioTrack(audioSource);
    target.on('write', ({ end }) => { if (end > 64 * 1024 ** 2 && !overLimit) { overLimit = true; cancel(); } });
    // Decode at most the output duration, into a single bounded stereo PCM buffer
    // (46.08 MB at 120 s). The original audio is streamed in small chunks.
    let addedPcm: Float32Array | undefined;
    if (addedTrack && sound) {
      const frames = totalFrames * (rate / fps);
      addedPcm = new Float32Array(frames * channels);
      const first = await addedTrack.getFirstTimestamp();
      let decoded = false;
      for await (const sample of new media.AudioSampleSink(addedTrack).samples(first, first + frames / rate)) {
        try {
          check();
          if (sample.numberOfChannels < 1 || sample.numberOfChannels > 2 || !Number.isFinite(sample.sampleRate) || sample.sampleRate <= 0 || sample.numberOfFrames > 480000) throw new VideoEngineError('tracks-unavailable');
          if (!sample.numberOfFrames) continue;
          decoded = true;
          const from = Math.max(0, Math.round((sample.timestamp - first) * rate));
          const to = Math.min(frames, Math.round((sample.timestamp + sample.duration - first) * rate));
          const raw = new Float32Array(sample.numberOfFrames * sample.numberOfChannels);
          sample.copyTo(raw, { planeIndex: 0, format: 'f32' });
          for (let i = from; i < to; i++) {
            const x = Math.max(0, Math.min(sample.numberOfFrames - 1, (i / rate + first - sample.timestamp) * sample.sampleRate));
            const lo = Math.floor(x), hi = Math.min(lo + 1, sample.numberOfFrames - 1), frac = x - lo;
            for (let c = 0; c < channels; c++) {
              const ch = Math.min(c, sample.numberOfChannels - 1);
              const a = raw[lo * sample.numberOfChannels + ch], b = raw[hi * sample.numberOfChannels + ch];
              addedPcm[i * channels + c] = (a + (b - a) * frac) * sound.options.volume;
            }
          }
        } finally { sample.close(); }
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      if (!decoded) throw new VideoEngineError('input-invalid');
    }
    check();
    await output.start();
    let offset = 0, written = 0;
    const audioChunk = async (data: Float32Array, frameOffset: number) => {
      check();
      if (sound && addedPcm) {
        const gain = sound.options.mode === 'mix' ? sound.options.originalVolume : 0;
        for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, data[i] * gain + (addedPcm[frameOffset * channels + i] ?? 0)));
      }
      const sample = new media.AudioSample({ data, format: 'f32', numberOfChannels: channels, sampleRate: rate, timestamp: frameOffset / rate });
      try { await audioSource!.add(sample); } finally { sample.close(); }
    };
    for (const clip of clips) {
      check();
      const startFrame = offset * (rate / fps), length = clip.count * (rate / fps);
      const copyAudio = async () => {
        if (!audioSource) return;
        let cursor = 0;
        const silenceTo = async (end: number) => {
          end = Math.min(length, end);
          while (cursor < end) { const n = Math.min(4096, end - cursor); await audioChunk(new Float32Array(n * channels), startFrame + cursor); cursor += n; }
        };
        if (clip.audio) {
          for await (const sample of new media.AudioSampleSink(clip.audio).samples()) {
            try {
              check();
              if (sample.numberOfChannels < 1 || sample.numberOfChannels > 2 || !Number.isFinite(sample.sampleRate) || sample.sampleRate <= 0 || sample.numberOfFrames > 480000) throw new VideoEngineError('tracks-unavailable');
              const from = Math.round((sample.timestamp - clip.first) * rate / factor);
              const to = Math.min(length, Math.round((sample.timestamp + sample.duration - clip.first) * rate / factor));
              if (to <= cursor || to <= 0) continue;
              await silenceTo(Math.max(0, from));
              const begin = Math.max(cursor, from, 0);
              const raw = new Float32Array(sample.numberOfFrames * sample.numberOfChannels);
              sample.copyTo(raw, { planeIndex: 0, format: 'f32' });
              for (let position = begin; position < to;) {
                const n = Math.min(4096, to - position), data = new Float32Array(n * channels);
                for (let i = 0; i < n; i++) {
                  const x = Math.max(0, Math.min(sample.numberOfFrames - 1, ((position + i) / rate * factor + clip.first - sample.timestamp) * sample.sampleRate));
                  const lo = Math.floor(x), hi = Math.min(lo + 1, sample.numberOfFrames - 1), frac = x - lo;
                  for (let c = 0; c < channels; c++) {
                    const ch = Math.min(c, sample.numberOfChannels - 1);
                    const a = raw[lo * sample.numberOfChannels + ch], b = raw[hi * sample.numberOfChannels + ch];
                    data[i * channels + c] = a + (b - a) * frac;
                  }
                }
                await audioChunk(data, startFrame + position);
                position += n; cursor = position;
              }
              if (cursor >= length) break;
            } finally { sample.close(); }
          }
        }
        await silenceTo(length);
      };
      const copyVideo = async () => {
        const timestamps = Array.from({ length: clip.count }, (_, i) => clip.first + Math.min(clip.duration - Math.min(0.000001, clip.duration / 2), i / fps * factor));
        const sink = new media.CanvasSink(clip.video, { width, height, fit, poolSize: 1 });
        let index = 0;
        for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
          check();
          if (!frame) throw new VideoEngineError('conversion-failed');
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
          ctx.drawImage(frame.canvas, 0, 0, width, height);
          await videoSource.add((offset + index) / fps, 1 / fps);
          index++; written++;
          progress({ phase: 'convert', value: written / totalFrames });
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
        if (index !== clip.count) throw new VideoEngineError('conversion-failed');
      };
      const guard = async (work: Promise<void>) => { try { await work; } catch (error) { cancel(); throw error; } };
      const results = await Promise.allSettled([guard(copyVideo()), guard(copyAudio())]);
      const failed = results.find(result => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
      offset += clip.count;
    }
    check();
    videoSource.close(); audioSource?.close();
    progress({ phase: 'finalize', value: 1 });
    await output.finalize();
    check();
    if (!target.buffer?.byteLength) throw new VideoEngineError('conversion-failed');
    if (target.buffer.byteLength > 64 * 1024 ** 2) throw new VideoEngineError('output-limit');
    const stem = files[0].name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
    const name = (sound ? stem + '-audio' : speed ? stem + '-speed-' + factor + 'x' : 'merged') + format.fileExtension, result = new File([target.buffer], name, { type: format.mimeType });
    success = true;
    return { file: result, fileName: name, format: formatId, mimeType: format.mimeType, videoCodec: codec, audioCodec: audioCodec ?? null, size: result.size };
  } catch (error) {
    if (signal.aborted) throw new VideoEngineError('cancelled');
    if (overLimit) throw new VideoEngineError('output-limit');
    if (error instanceof VideoEngineError) throw error;
    throw new VideoEngineError('conversion-failed');
  } finally {
    signal.removeEventListener('abort', cancel);
    dispose();
    if (!success) await output?.cancel().catch(() => undefined);
  }
}

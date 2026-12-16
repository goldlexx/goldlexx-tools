import { videoOutputTimestamp } from './output-storage.ts';
import { prepareOverlay } from './overlay.ts';
import type { VideoConversionResult, VideoConversionOptions, VideoOutputFormatId, VideoProgress } from './contracts.ts';
import { checkVideoInput, videoLimits } from './limits.ts';
import { VideoEngineError } from './engine.ts';
import { isValidVideoResize } from './resize-options.ts';
import { isValidVideoTransform, videoTransformOptions } from './transform-options.ts';
import { initialAudioRate, initialVideoRate, retryRates, type TargetBreakdown, type TargetRates } from './target-size.ts';

type Media = typeof import('mediabunny');
type VideoTrackLike = {
  getCodec(): Promise<string | null>;
  canDecode(): Promise<boolean>;
  getDisplayWidth(): Promise<number>;
  getDisplayHeight(): Promise<number>;
  computeFrameRateMetrics?(options?: { targetPacketCount?: number }): Promise<{ bestGuessFrameRate: number }>;
};
type AudioTrackLike = {
  getCodec(): Promise<string | null>;
  canDecode(): Promise<boolean>;
  getNumberOfChannels(): Promise<number>;
  getSampleRate(): Promise<number>;
};
type VideoCodec = 'avc' | 'vp9' | 'vp8';
type AudioCodec = 'aac' | 'opus' | 'vorbis';
type OutputFormat = InstanceType<Media['Mp4OutputFormat']> | InstanceType<Media['WebMOutputFormat']>;
type OutputProfile = {
  format: OutputFormat;
  videoCandidates: VideoCodec[];
  audioCandidates: AudioCodec[];
};

const TEMP_RETENTION_MS = 24 * 60 * 60 * 1000;

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new VideoEngineError('cancelled');
}

function outputName(inputName: string, extension: string) {
  const dot = inputName.lastIndexOf('.');
  const stem = (dot > 0 ? inputName.slice(0, dot) : inputName)
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim() || 'video';
  return stem + extension;
}

async function cleanupStaleOpfsFiles(root: FileSystemDirectoryHandle) {
  try {
    const directory = root as unknown as { entries?: () => AsyncIterableIterator<[string, FileSystemHandle]> };
    const entries = directory.entries?.call(root);
    if (!entries) return;
    for await (const [name, entry] of entries) {
      if (entry.kind !== 'file') continue;
      const timestamp = videoOutputTimestamp(name);
      if (timestamp !== undefined && Date.now() - timestamp > TEMP_RETENTION_MS) {
        await root.removeEntry(name).catch(() => undefined);
      }
    }
  } catch {
    // Cleanup is best-effort; the current conversion still owns and removes its own file.
  }
}

async function canEncodeVideo(media: Media, track: VideoTrackLike, codec: VideoCodec, forceTranscode = false, outputSize?: { width: number; height: number }, swapDimensions = false) {
  const sourceCodec = await track.getCodec();
  if (!forceTranscode && sourceCodec === codec) return true;
  if (!await track.canDecode().catch(() => false)) return false;
  const [rawWidth, rawHeight, metrics] = await Promise.all([
    track.getDisplayWidth().catch(() => 1280),
    track.getDisplayHeight().catch(() => 720),
    (track.computeFrameRateMetrics?.({ targetPacketCount: 64 }) ?? Promise.resolve(null)).catch(() => null),
  ]);
  const width = outputSize?.width ?? Math.max(16, Math.floor(((swapDimensions ? rawHeight : rawWidth) || 1280) / 2) * 2);
  const height = outputSize?.height ?? Math.max(16, Math.floor(((swapDimensions ? rawWidth : rawHeight) || 720) / 2) * 2);
  const frameRate = metrics?.bestGuessFrameRate && Number.isFinite(metrics.bestGuessFrameRate)
    ? Math.max(1, Math.min(120, metrics.bestGuessFrameRate))
    : 30;
  const encodable = await media.getEncodableVideoCodecs([codec], { width, height, frameRate }).catch(() => []);
  return (encodable as unknown as string[]).includes(codec);
}

async function canEncodeAudio(media: Media, track: AudioTrackLike, codec: AudioCodec, forceTranscode = false) {
  const sourceCodec = await track.getCodec();
  if (!forceTranscode && sourceCodec === codec) return true;
  if (!await track.canDecode().catch(() => false)) return false;
  const [channels, sampleRate] = await Promise.all([
    track.getNumberOfChannels().catch(() => 2),
    track.getSampleRate().catch(() => 48_000),
  ]);
  const encodable = await media.getEncodableAudioCodecs([codec], {
    numberOfChannels: channels || 2,
    sampleRate: sampleRate || 48_000,
  }).catch(() => []);
  return (encodable as unknown as string[]).includes(codec);
}

async function chooseVideoCodec(media: Media, tracks: VideoTrackLike[], candidates: VideoCodec[], forceTranscode = false, outputSize?: { width: number; height: number }, swapDimensions = false) {
  for (const codec of candidates) {
    const checks = await Promise.all(tracks.map(track => canEncodeVideo(media, track, codec, forceTranscode, outputSize, swapDimensions)));
    if (checks.every(Boolean)) return codec;
  }
  throw new VideoEngineError('codec-unavailable');
}

async function chooseAudioCodec(media: Media, tracks: AudioTrackLike[], candidates: AudioCodec[], forceTranscode = false) {
  if (!tracks.length) return null;
  for (const codec of candidates) {
    const checks = await Promise.all(tracks.map(track => canEncodeAudio(media, track, codec, forceTranscode)));
    if (checks.every(Boolean)) return codec;
  }
  throw new VideoEngineError('codec-unavailable');
}

function getOutputProfile(media: Media, formatId: VideoOutputFormatId): OutputProfile {
  if (formatId === 'mp4') {
    return { format: new media.Mp4OutputFormat(), videoCandidates: ['avc'], audioCandidates: ['aac'] };
  }
  return {
    format: new media.WebMOutputFormat(),
    videoCandidates: ['vp9', 'vp8'],
    audioCandidates: ['opus', 'vorbis'],
  };
}

export async function convertVideo(
  file: File,
  formatId: VideoOutputFormatId,
  signal: AbortSignal,
  progress: (value: VideoProgress) => void,
  options: VideoConversionOptions = {},
): Promise<VideoConversionResult> {
  if (options.targetBytes === undefined) return convertPass(file, formatId, signal, progress, options);

  const started = performance.now();
  // One worker retains both attempts until it can select the result. Never restart its timeout.
  const firstRate: { value?: TargetRates } = {};
  const first = await convertPass(file, formatId, signal, event => progress({ ...event, pass: 1 }), options, undefined, firstRate);
  let second: VideoConversionResult | undefined;
  try {
    throwIfAborted(signal);
    if (first.size <= options.targetBytes || !firstRate.value ||
        performance.now() - started >= videoLimits.conversionTimeoutMs / 2) return first;

    const measured = await measureTarget(first, signal);
    const rates = retryRates(options.targetBytes, measured, firstRate.value);
    if (!rates || performance.now() - started >= videoLimits.conversionTimeoutMs / 2) return first;
    // Bound the combined retained results even if OPFS stops working between passes.
    const retainedMemory = first.temporaryEntry ? 0 : first.size;
    second = await convertPass(file, formatId, signal, event => progress({ ...event, pass: 2 }), options, rates, undefined, first.size, retainedMemory);
    throwIfAborted(signal);
    if (second.size < first.size) {
      await releaseTargetResult(first);
      throwIfAborted(signal);
      return second;
    }
    await releaseTargetResult(second);
    throwIfAborted(signal);
    return first;
  } catch (error) {
    await releaseTargetResult(second);
    if (signal.aborted || error instanceof VideoEngineError && error.code === 'cancelled') {
      await releaseTargetResult(first);
      throw new VideoEngineError('cancelled');
    }
    // A failed measurement/retry does not invalidate the completed first output.
    return first;
  }
}

async function releaseTargetResult(result?: VideoConversionResult) {
  if (!result?.temporaryEntry) return;
  const entry = result.temporaryEntry;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(entry);
  } catch {
    // Cleanup is best-effort; the ordinary retention sweep also handles an interrupted job.
  }
}

async function measureTarget(result: VideoConversionResult, signal: AbortSignal): Promise<TargetBreakdown> {
  const media = await import('mediabunny');
  const input = new media.Input({
    source: new media.BlobSource(result.file, { maxCacheSize: 1024 ** 2 }),
    formats: [media.MP4, media.WEBM],
  });
  const packetBytes = async (track: import('mediabunny').InputTrack) => {
    let bytes = 0;
    for await (const packet of new media.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      throwIfAborted(signal);
      bytes += packet.byteLength;
    }
    return bytes;
  };
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new VideoEngineError('conversion-failed');
    const audioTrack = await input.getPrimaryAudioTrack();
    const video = await packetBytes(videoTrack);
    const audio = audioTrack ? await packetBytes(audioTrack) : 0;
    const channels = audioTrack ? await audioTrack.getNumberOfChannels() : 0;
    throwIfAborted(signal);
    return { video, audio, channels, container: result.size - video - audio };
  } finally {
    input.dispose();
  }
}

// WebKitGTK may report successful AAC encoding while assigning source chunk
// timestamps to encoder output. Reject actual overlapping access units, not
// AAC generally. Packet copies bypass this check, including AVC/AAC remux.
async function checkEncodedAac(media: Media, file: File, signal: AbortSignal) {
  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 1024 ** 2 }),
    formats: [media.MP4],
  });
  try {
    const tracks = await input.getAudioTracks();
    if (!tracks.length) throw new VideoEngineError('codec-unavailable');
    for (const track of tracks) {
      const rate = await track.getSampleRate();
      const description = (await track.getDecoderConfig())?.description;
      const asc = ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description ?? new ArrayBuffer(0));
      // AAC-LC with indexed frequency: bit 13 is GASpecificConfig.frameLengthFlag.
      // Other profiles and explicit frequency have a different bit layout.
      const lc = asc.length >= 2 && (asc[0]! >> 3) === 2 && (asc[0]! & 7) !== 7;
      const samples = lc ? (asc[1]! & 4 ? 960 : 1024) : 0;
      let previous: number | undefined;
      let count = 0;
      for await (const packet of new media.EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
        throwIfAborted(signal);
        if (previous !== undefined) {
          const delta = Math.round((packet.timestamp - previous) * rate);
          // First packet may carry a priming edit. Allow one sample of timebase rounding.
          if (delta <= 0 || (count > 1 && delta + 1 < samples)) throw new VideoEngineError('codec-unavailable');
        }
        previous = packet.timestamp;
        count++;
      }
      if (!count) throw new VideoEngineError('codec-unavailable');
    }
  } finally {
    input.dispose();
  }
}

async function convertPass(
  file: File,
  formatId: VideoOutputFormatId,
  signal: AbortSignal,
  progress: (value: VideoProgress) => void,
  options: VideoConversionOptions,
  rates?: TargetRates,
  firstRate?: { value?: TargetRates },
  retainedOutput = 0,
  retainedMemory = 0,
): Promise<VideoConversionResult> {
  const overlay = options.overlay;
  let renderer: Awaited<ReturnType<typeof prepareOverlay>> | undefined;
  let overlayCanvas: OffscreenCanvas | undefined;
  const compression = options.compression;
  const trim = options.trim;
  const crop = options.crop;
  const resize = options.resize;
  const transform = options.transform;
  if (options.removeAudio !== undefined && typeof options.removeAudio !== 'boolean') throw new VideoEngineError('input-invalid');
  const removeAudio = options.removeAudio === true;
  if (transform && !isValidVideoTransform(transform)) throw new VideoEngineError('transform-invalid');
  const rotation = transform ? videoTransformOptions(transform) : undefined;
  if (resize && !isValidVideoResize(resize)) throw new VideoEngineError('resize-range');
  if (crop && (![crop.left, crop.top, crop.width, crop.height].every(Number.isSafeInteger) || crop.left < 0 || crop.top < 0 || crop.width < 2 || crop.height < 2 || crop.width % 2 !== 0 || crop.height % 2 !== 0)) throw new VideoEngineError('crop-range');
  if (trim && (!Number.isFinite(trim.start) || trim.start < 0 || (trim.end !== undefined && (!Number.isFinite(trim.end) || trim.end <= trim.start)))) throw new VideoEngineError('trim-range');
  if (compression !== undefined && !['low', 'medium', 'high'].includes(compression)) throw new VideoEngineError('input-invalid');
  const sizeError = checkVideoInput(file);
  if (sizeError) throw new VideoEngineError(sizeError);
  throwIfAborted(signal);

  progress({ phase: 'engine' });
  let media: Media;
  try {
    media = await import('mediabunny');
  } catch {
    throw new VideoEngineError('engine-load');
  }
  throwIfAborted(signal);

  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS],
  });

  let output: InstanceType<Media['Output']> | undefined;
  type ConversionInstance = Awaited<ReturnType<Media['Conversion']['init']>>;
  let conversion: ConversionInstance | undefined;
  let root: FileSystemDirectoryHandle | undefined;
  let tempName: string | undefined;
  let fileHandle: FileSystemFileHandle | undefined;
  let opfsWritable: FileSystemWritableFileStream | undefined;
  let bufferTarget: InstanceType<Media['BufferTarget']> | undefined;
  let stopWriteListener: (() => void) | undefined;
  let outputLimitExceeded = false;
  let maxOutputBytes = videoLimits.maxOutputBytes - retainedOutput;
  const maxMemoryOutputBytes = Math.min(maxOutputBytes, videoLimits.maxMemoryOutputBytes - retainedMemory);
  let retainOutput = false;

  const abortConversion = () => {
    if (conversion) void conversion.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', abortConversion, { once: true });

  try {
    progress({ phase: 'probe' });
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    throwIfAborted(signal);

    const [videoTracks, audioTracks] = await Promise.all([
      input.getVideoTracks(),
      input.getAudioTracks(),
    ]) as [VideoTrackLike[], AudioTrackLike[]];
    if (!videoTracks.length) throw new VideoEngineError('input-invalid');
    let targetQuality: import('mediabunny').Quality | undefined;
    if (options.targetBytes!==undefined) {
      const track=await input.getPrimaryVideoTrack();
      if (!track || await track.hasHighDynamicRange() || videoTracks.length!==1 || audioTracks.length>1 ||
          !Number.isSafeInteger(options.targetBytes) || options.targetBytes<10000 || options.targetBytes>500000000)
        throw new VideoEngineError('input-invalid');
      const duration=await input.computeDuration()-await input.getFirstTimestamp();
      const bitrate = rates?.video ?? initialVideoRate(options.targetBytes, duration, !removeAudio && audioTracks.length > 0);
      if (bitrate === undefined) throw new VideoEngineError('limits');
      if (firstRate) firstRate.value = { video: bitrate, audio: initialAudioRate };
      targetQuality = new media.Quality({ bitrate });
    }
    if (overlay) {
      const track = await input.getPrimaryVideoTrack();
      if (!track || videoTracks.length !== 1 || audioTracks.length > 1 || removeAudio || trim || compression || crop || resize || transform ||
          await track.hasHighDynamicRange()) throw new VideoEngineError('tracks-unavailable');
      // computeDuration is an end timestamp. Conversion normalizes sample PTS
      // by the first non-negative presentation origin; don't subtract it twice.
      const [width, height, first, end, videoEnd] = await Promise.all([
        track.getDisplayWidth(), track.getDisplayHeight(), input.getFirstTimestamp(),
        input.computeDuration(), track.computeDuration(),
      ]);
      const origin = Math.max(0, first);
      const duration = end - origin;
      if (!(duration>0 && duration<=600 && width>=64 && height>=64 && width*height<=2073600 && !(width%2 || height%2))) throw new VideoEngineError('limits');
      renderer = await prepareOverlay(overlay, videoEnd - origin).catch(()=>{throw new VideoEngineError('input-invalid');});
      if (overlay.kind === 'subtitles' && !renderer.hasCues) throw new VideoEngineError('subtitle-empty');
    }
    if (crop) {
      for (const track of videoTracks) {
        const [width, height] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight()]);
        if (crop.left + crop.width > width || crop.top + crop.height > height) throw new VideoEngineError('crop-range');
      }
    }

    let trimTimestamps: { start: number; end: number } | undefined;
    if (trim) {
      progress({ phase: 'duration' });
      const tracks = [...await input.getVideoTracks(), ...await input.getAudioTracks()];
      const [first, end] = await Promise.all([input.getFirstTimestamp(tracks), input.computeDuration(tracks)]);
      throwIfAborted(signal);
      const duration = end - first;
      const requestedEnd = trim.end ?? duration;
      // Permit only a tiny rounding tolerance for decimal time entry.
      if (!Number.isFinite(duration) || duration <= 0 || trim.start >= duration || requestedEnd > duration + 0.001) throw new VideoEngineError('trim-range');
      trimTimestamps = { start: first + trim.start, end: first + Math.min(duration, requestedEnd) };
    }
    const profile = getOutputProfile(media, formatId);
    if (!profile.format.getSupportedVideoCodecs().some(codec => profile.videoCandidates.includes(codec as VideoCodec))) {
      throw new VideoEngineError('codec-unavailable');
    }
    if (!removeAudio && audioTracks.length && !profile.format.getSupportedAudioCodecs().some(codec => profile.audioCandidates.includes(codec as AudioCodec))) {
      throw new VideoEngineError('codec-unavailable');
    }

    progress({ phase: 'capabilities' });
    // Prefer packet copying when all video tracks use the same compatible codec.
    const sourceCodecs = removeAudio ? await Promise.all(videoTracks.map(track => track.getCodec())) : [];
    const preferred = profile.videoCandidates.find(codec => sourceCodecs.length > 0 && sourceCodecs.every(source => source === codec));
    const videoCandidates = preferred ? [preferred, ...profile.videoCandidates.filter(codec => codec !== preferred)] : profile.videoCandidates;
    const [videoCodec, audioCodec] = await Promise.all([
      chooseVideoCodec(media, videoTracks, videoCandidates, Boolean(targetQuality || overlay || compression || trim || crop || resize || transform), resize ?? crop, rotation?.rotate === 90 || rotation?.rotate === 270),
      removeAudio ? Promise.resolve(null) : chooseAudioCodec(media, audioTracks, profile.audioCandidates, Boolean(targetQuality || trim)),
    ]);
    throwIfAborted(signal);

    let target: InstanceType<Media['StreamTarget']> | InstanceType<Media['BufferTarget']>;
    const hasOpfs = typeof navigator !== 'undefined'
      && !!navigator.storage
      && typeof navigator.storage.getDirectory === 'function';

    if (hasOpfs) {
      try {
        root = await navigator.storage.getDirectory();
        await cleanupStaleOpfsFiles(root);
        tempName = videoLimits.opfsTempPrefix + Date.now() + '-' + crypto.randomUUID() + '.tmp';
        fileHandle = await root.getFileHandle(tempName, { create: true });
        opfsWritable = await fileHandle.createWritable();
        target = new media.StreamTarget(opfsWritable, { chunked: true, chunkSize: 4 * 1024 ** 2 });
      } catch (error) {
        await opfsWritable?.abort(error).catch(() => undefined);
        if (root && tempName) await root.removeEntry(tempName).catch(() => undefined);
        root = undefined;
        tempName = undefined;
        fileHandle = undefined;
        opfsWritable = undefined;
        if (file.size > videoLimits.maxMemoryOutputBytes || maxMemoryOutputBytes <= 0) {
          const message = error instanceof Error ? error.message.toLowerCase() : '';
          throw new VideoEngineError(message.includes('quota') ? 'storage-quota' : 'storage-unavailable');
        }
        maxOutputBytes = maxMemoryOutputBytes;
        bufferTarget = new media.BufferTarget();
        target = bufferTarget;
      }
    } else {
      if (file.size > videoLimits.maxMemoryOutputBytes || maxMemoryOutputBytes <= 0) throw new VideoEngineError('storage-unavailable');
      maxOutputBytes = maxMemoryOutputBytes;
      bufferTarget = new media.BufferTarget();
      target = bufferTarget;
    }

    // Linux WebKit can accept decoded YUV frames, then produce a frozen AVC
    // picture or invalid colour metadata. Snapshot SDR frames only for direct
    // transcodes. Never turn compatible AVC packet copies into encodes.
    const linuxWebKit = typeof navigator !== 'undefined' && /^Linux/.test(navigator.platform)
      && /AppleWebKit/.test(navigator.userAgent) && !/Chrom(e|ium)|Android/.test(navigator.userAgent);
    const snapshotAvcCandidate = linuxWebKit && videoCodec === 'avc' && !renderer && !resize && !crop && !transform
      && typeof OffscreenCanvas !== 'undefined' && typeof VideoFrame !== 'undefined'
      && videoTracks.length === 1
      && (compression !== undefined || !!targetQuality || !!trim || await videoTracks[0]!.getCodec() !== 'avc');
    const snapshotTrack = snapshotAvcCandidate ? await input.getPrimaryVideoTrack() : null;
    const snapshotAvc = snapshotTrack && !await snapshotTrack.hasHighDynamicRange();

    output = new media.Output({ format: profile.format, target });
    throwIfAborted(signal);
    conversion = await media.Conversion.init({
      input,
      output,
      tracks: 'all',
      ...(trimTimestamps ? { trim: trimTimestamps } : {}),
      video: {
        codec: videoCodec,
        ...(renderer || snapshotAvc ? {
          forceTranscode:true, allowTransformationMetadata:false,
          process(sample:import('mediabunny').VideoSample){
            throwIfAborted(signal);
            const {displayWidth:w,displayHeight:h}=sample;
            if(renderer && w*h>2073600) throw new VideoEngineError('limits');
            if (!overlayCanvas || overlayCanvas.width !== w || overlayCanvas.height !== h) {
              overlayCanvas = new OffscreenCanvas(w, h);
            }
            const ctx = overlayCanvas.getContext('2d');
            if (!ctx) throw new VideoEngineError('conversion-failed');
            ctx.clearRect(0, 0, w, h);
            sample.draw(ctx, 0, 0, w, h);
            if (renderer && !renderer.draw(ctx, sample.timestamp, sample.duration)) throw new VideoEngineError('subtitle-density');
            // Materialize a separate snapshot now. Mediabunny owns and closes it
            // after encoding, and applies WebCodecs backpressure in source.add().
            // Without VideoFrame we can't assume a synchronous pixel snapshot.
            if (typeof VideoFrame === 'undefined') {
              const singleUse = overlayCanvas;
              overlayCanvas = undefined;
              return singleUse;
            }
            return new media.VideoSample(overlayCanvas, { timestamp: sample.timestamp, duration: sample.duration });
          }
        }:{}),
        ...(trim || crop || resize || transform ? { forceTranscode: true } : {}),
        ...(rotation ? { ...rotation, allowTransformationMetadata: false } : {}),
        ...(crop ? { crop } : {}),
        ...(resize ? { width: resize.width, height: resize.height, fit: resize.fit } : {}),
        ...(targetQuality ? {forceTranscode:true,quality:targetQuality} : compression ? { forceTranscode: true, quality: compression === 'low' ? media.QUALITY_LOW : compression === 'medium' ? media.QUALITY_MEDIUM : media.QUALITY_HIGH } : {}),
      },
      ...(removeAudio ? { audio: { discard: true } } : audioCodec ? { audio: { codec: audioCodec, ...(targetQuality ? {forceTranscode:true,quality:new media.Quality({bitrate:rates?.audio ?? initialAudioRate})} : trim ? { forceTranscode: true } : {}) } } : {}),
      showWarnings: false,
    });
    if (overlay && conversion.discardedTracks.some(({ reason }) =>
      reason === 'no_encodable_target_codec' || reason === 'undecodable_source_codec')) throw new VideoEngineError('codec-unavailable');
    if (conversion.discardedTracks.some(({ track, reason }) => !(removeAudio && track.type === 'audio' && reason === 'discarded_by_user')) || (removeAudio && conversion.utilizedTracks.some(track => track.type === 'audio'))) throw new VideoEngineError('tracks-unavailable');
    if (!conversion.isValid) throw new VideoEngineError('codec-unavailable');
    throwIfAborted(signal);

    stopWriteListener = target.on('write', ({ end }) => {
      if (end > maxOutputBytes && !outputLimitExceeded) {
        outputLimitExceeded = true;
        void conversion?.cancel().catch(() => undefined);
      }
    });

    progress({ phase: 'convert', value: 0 });
    conversion.onProgress = (value: number, processedSeconds: number) => {
      if (signal.aborted) return;
      progress({
        phase: 'convert',
        value: Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0,
        processedSeconds: Number.isFinite(processedSeconds) ? processedSeconds : undefined,
      });
    };
    await conversion.execute();
    if (renderer && !renderer.complete()) throw new VideoEngineError('subtitle-empty');
    if (outputLimitExceeded) throw new VideoEngineError('output-limit');
    throwIfAborted(signal);

    progress({ phase: 'finalize', value: 1 });
    const name = outputName(file.name, (overlay ? '-'+overlay.kind : removeAudio ? '-muted' : transform ? '-transformed' : resize ? '-' + resize.width + 'x' + resize.height : crop ? '-cropped' : trim ? '-trimmed' : compression || targetQuality ? '-compressed' : '') + profile.format.fileExtension);
    let resultFile: File;
    if (fileHandle) {
      const storedFile = await fileHandle.getFile();
      resultFile = new File([storedFile], name, { type: profile.format.mimeType, lastModified: Date.now() });
    } else {
      const buffer = bufferTarget?.buffer;
      if (!buffer) throw new VideoEngineError('conversion-failed');
      resultFile = new File([buffer], name, { type: profile.format.mimeType, lastModified: Date.now() });
    }
    if (resultFile.size > maxOutputBytes) throw new VideoEngineError('output-limit');
    if (resultFile.size === 0) throw new VideoEngineError('conversion-failed');
    if (linuxWebKit && audioCodec === 'aac' &&
        (targetQuality || trim || (await Promise.all(audioTracks.map(track => track.getCodec()))).some(codec => codec !== 'aac'))) {
      await checkEncodedAac(media, resultFile, signal);
    }
    // Keep OPFS backing storage alive until the main thread releases the result.
    throwIfAborted(signal);
    retainOutput = Boolean(tempName);
    return {
      file: resultFile,
      ...(tempName ? { temporaryEntry: tempName } : {}),
      fileName: name,
      format: formatId,
      mimeType: profile.format.mimeType,
      videoCodec,
      audioCodec,
      size: resultFile.size,
    };
  } catch (error) {
    if (conversion && conversion.state !== 'done' && conversion.state !== 'canceled') {
      await conversion.cancel().catch(() => undefined);
    }
    // A pump failure starts cancellation without awaiting it; "canceled" does
    // not mean the underlying stream has relinquished its file lock yet.
    if (output && output.state !== 'finalized') {
      await output.cancel().catch(() => undefined);
    }
    if (outputLimitExceeded) throw new VideoEngineError('output-limit');
    if (error instanceof VideoEngineError) throw error;
    if (signal.aborted || error instanceof media.ConversionCanceledError) throw new VideoEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota') || message.includes('disk full') || message.includes('not enough space')) {
      throw new VideoEngineError('storage-quota');
    }
    throw new VideoEngineError('conversion-failed');
  } finally {
    renderer?.close();
    if (overlayCanvas) overlayCanvas.width = 0;
    signal.removeEventListener('abort', abortConversion);
    stopWriteListener?.();
    input.dispose();
    if (!retainOutput && root && tempName) {
      await opfsWritable?.abort().catch(() => undefined);
      await root.removeEntry(tempName).catch(() => undefined);
    }
  }
}

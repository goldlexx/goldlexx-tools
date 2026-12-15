import type { VideoErrorCode, VideoInputProfile, VideoProgress, VideoTrackProfile } from './contracts.ts';
import { checkVideoInput, videoLimits } from './limits.ts';

export class VideoEngineError extends Error {
  readonly code: VideoErrorCode;
  constructor(code: VideoErrorCode, message = code) {
    super(message);
    this.code = code;
  }
}

type TrackLike = {
  id: number;
  type: string;
  getCodec(): Promise<string | null>;
  getCodecParameterString(): Promise<string | null>;
  getName(): Promise<string | null>;
  getLanguageCode(): Promise<string>;
  getAverageBitrate(): Promise<number | null>;
  getDurationFromMetadata(): Promise<number | null>;
  getFirstTimestamp(): Promise<number>;
  canDecode(): Promise<boolean>;
  getDisplayWidth?(): Promise<number>;
  getDisplayHeight?(): Promise<number>;
  getRotation?(): Promise<number>;
  getSampleRate?(): Promise<number>;
  getNumberOfChannels?(): Promise<number>;
  computeFrameRateMetrics?(options?: { targetPacketCount?: number }): Promise<{ bestGuessFrameRate: number }>;
  computeDuration?(): Promise<number>;
};

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new VideoEngineError('cancelled');
}

async function loadMedia() {
  try {
    return await import('mediabunny');
  } catch {
    throw new VideoEngineError('engine-load');
  }
}

async function readTrack(track: TrackLike): Promise<VideoTrackProfile> {
  const safe = async <T>(task: (() => Promise<T>) | undefined, fallback: T): Promise<T> => {
    if (!task) return fallback;
    try { return await task(); } catch { return fallback; }
  };
  const [codec, codecString, name, language, bitrate, durationEnd, firstTimestamp, canDecode] = await Promise.all([
    safe(() => track.getCodec(), null),
    safe(() => track.getCodecParameterString(), null),
    safe(() => track.getName(), null),
    safe(() => track.getLanguageCode(), 'und'),
    safe(() => track.getAverageBitrate(), null),
    safe(() => track.getDurationFromMetadata(), null),
    safe(() => track.getFirstTimestamp(), 0),
    safe(() => track.canDecode(), false),
  ]);
  const profile: VideoTrackProfile = {
    id: track.id,
    type: track.type === 'video' || track.type === 'audio' ? track.type : 'other',
    codec: codec ?? 'unknown',
    codecString,
    name,
    language,
    bitrate,
    durationSeconds: durationEnd === null ? null : Math.max(0, durationEnd - firstTimestamp),
    canDecode,
  };
  if (track.type === 'video') {
    const [width, height, rotation] = await Promise.all([
      safe(() => track.getDisplayWidth?.() ?? Promise.reject(), 0),
      safe(() => track.getDisplayHeight?.() ?? Promise.reject(), 0),
      safe(() => track.getRotation?.() ?? Promise.reject(), 0),
    ]);
    profile.width = width;
    profile.height = height;
    profile.rotation = rotation;
  } else if (track.type === 'audio') {
    const [sampleRate, channels] = await Promise.all([
      safe(() => track.getSampleRate?.() ?? Promise.reject(), 0),
      safe(() => track.getNumberOfChannels?.() ?? Promise.reject(), 0),
    ]);
    profile.sampleRate = sampleRate;
    profile.channels = channels;
  }
  return profile;
}

export async function probeVideo(
  file: File,
  signal: AbortSignal,
  progress: (value: VideoProgress) => void,
): Promise<VideoInputProfile> {
  const sizeError = checkVideoInput(file);
  if (sizeError) throw new VideoEngineError(sizeError);
  throwIfAborted(signal);

  progress({ phase: 'engine' });
  const media = await loadMedia();
  throwIfAborted(signal);

  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats: [media.MP4, media.QTFF, media.WEBM, media.MATROSKA, media.MPEG_TS],
  });
  let inputDisposed = false;
  const disposeInput = () => {
    if (inputDisposed) return;
    inputDisposed = true;
    input.dispose();
  };
  const disposeOnAbort = () => disposeInput();
  signal.addEventListener('abort', disposeOnAbort, { once: true });

  try {
    progress({ phase: 'probe' });
    if (!await input.canRead()) throw new VideoEngineError('input-invalid');
    throwIfAborted(signal);

    const [format, mimeType, tracks, videoTracks] = await Promise.all([
      input.getFormat(),
      input.getMimeType(),
      input.getTracks(),
      input.getVideoTracks(),
    ]);
    if (!videoTracks.length) throw new VideoEngineError('input-invalid');
    throwIfAborted(signal);

    progress({ phase: 'tracks' });
    const boundedTracks = tracks.slice(0, videoLimits.maxTracks) as TrackLike[];
    const trackProfiles = await Promise.all(boundedTracks.map(readTrack));
    const primaryVideo = await input.getPrimaryVideoTrack() as unknown as TrackLike | null;
    if (!primaryVideo) throw new VideoEngineError('input-invalid');

    const [width, height, rotation, videoCodec, videoCodecString, videoCanDecode, averageBitrate, metadataEnd, firstTimestamp] = await Promise.all([
      primaryVideo.getDisplayWidth?.() ?? Promise.resolve(0),
      primaryVideo.getDisplayHeight?.() ?? Promise.resolve(0),
      primaryVideo.getRotation?.() ?? Promise.resolve(0),
      primaryVideo.getCodec(),
      primaryVideo.getCodecParameterString(),
      primaryVideo.canDecode().catch(() => false),
      primaryVideo.getAverageBitrate().catch(() => null),
      input.getDurationFromMetadata(tracks),
      input.getFirstTimestamp(tracks),
    ]);
    throwIfAborted(signal);

    progress({ phase: 'duration' });
    let durationSeconds = metadataEnd === null ? null : Math.max(0, metadataEnd - firstTimestamp);
    let durationSource: VideoInputProfile['durationSource'] = durationSeconds && durationSeconds > 0 ? 'metadata' : 'unknown';
    if (!durationSeconds || durationSeconds <= 0) {
      try {
        const [computedEnd, videoStart] = await Promise.all([
          primaryVideo.computeDuration?.(), primaryVideo.getFirstTimestamp(),
        ]);
        const computed = computedEnd === undefined ? 0 : computedEnd - videoStart;
        if (computed > 0 && Number.isFinite(computed)) {
          durationSeconds = computed;
          durationSource = 'computed';
        }
      } catch {
        if (signal.aborted) throw new VideoEngineError('cancelled');
      }
    }

    let frameRate: number | null = null;
    try {
      const metrics = await primaryVideo.computeFrameRateMetrics?.({ targetPacketCount: videoLimits.frameRateProbePackets });
      if (metrics && Number.isFinite(metrics.bestGuessFrameRate) && metrics.bestGuessFrameRate > 0) {
        frameRate = metrics.bestGuessFrameRate;
      }
    } catch {
      if (signal.aborted) throw new VideoEngineError('cancelled');
    }
    throwIfAborted(signal);

    progress({ phase: 'capabilities' });
    const sourceWidth = Number.isFinite(width) && width > 0 ? width : 1280;
    const sourceHeight = Number.isFinite(height) && height > 0 ? height : 720;
    const capabilityWidth = Math.max(16, Math.floor(sourceWidth / 2) * 2);
    const capabilityHeight = Math.max(16, Math.floor(sourceHeight / 2) * 2);
    const capabilityFps = frameRate && Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
    const [outputVideoCodecs, outputAudioCodecs] = await Promise.all([
      media.getEncodableVideoCodecs(
        ['avc', 'hevc', 'vp8', 'vp9', 'av1'],
        { width: capabilityWidth, height: capabilityHeight, frameRate: capabilityFps },
      ).catch(() => []),
      media.getEncodableAudioCodecs(
        ['aac', 'opus'],
        { numberOfChannels: 2, sampleRate: 48_000 },
      ).catch(() => []),
    ]);
    throwIfAborted(signal);

    return {
      fileName: file.name,
      fileBytes: file.size,
      container: format.name,
      mimeType,
      durationSeconds: durationSeconds && durationSeconds > 0 ? durationSeconds : null,
      durationSource,
      width,
      height,
      rotation,
      frameRate,
      videoCodec: videoCodec ?? 'unknown',
      videoCodecString,
      videoCanDecode,
      averageBitrate,
      trackCount: tracks.length,
      tracksTruncated: tracks.length > boundedTracks.length,
      tracks: trackProfiles,
      outputVideoCodecs,
      outputAudioCodecs,
    };
  } catch (error) {
    if (error instanceof VideoEngineError) throw error;
    if (signal.aborted) throw new VideoEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new VideoEngineError('limits');
    if (message.includes('codec')) throw new VideoEngineError('codec-unavailable');
    throw new VideoEngineError('input-invalid');
  } finally {
    signal.removeEventListener('abort', disposeOnAbort);
    disposeInput();
  }
}

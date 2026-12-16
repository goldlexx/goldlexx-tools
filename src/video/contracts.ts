export type VideoErrorCode =
  | 'gif-range'
  | 'frame-range'
  | 'transform-invalid'
  | 'resize-range'
  | 'crop-range'
  | 'trim-range'
  | 'subtitle-empty'
  | 'subtitle-density'
  | 'input-invalid'
  | 'codec-unavailable'
  | 'engine-load'
  | 'limits'
  | 'cancelled'
  | 'timeout'
  | 'worker-error'
  | 'tracks-unavailable'
  | 'storage-unavailable'
  | 'storage-quota'
  | 'output-limit'
  | 'conversion-failed';

export type VideoOutputFormatId = 'mp4' | 'webm';
export type VideoCompressionLevel = 'high' | 'medium' | 'low';
export type VideoTrimRange = { start: number; end?: number };
export type VideoCrop = { left: number; top: number; width: number; height: number };
export type VideoResize = { width: number; height: number; fit: 'contain' | 'cover' | 'fill' };
export type VideoTransform = { rotation: 0 | 90 | 180 | 270; mirror: 'none' | 'horizontal' | 'vertical' | 'both' };
export type VideoConversionOptions = { targetBytes?: number; overlay?: import('./overlay.ts').Overlay; compression?: VideoCompressionLevel; trim?: VideoTrimRange; crop?: VideoCrop; resize?: VideoResize; transform?: VideoTransform; removeAudio?: boolean };
export type VideoProgressPhase = 'engine' | 'probe' | 'tracks' | 'duration' | 'capabilities' | 'convert' | 'finalize';
export type VideoProgress = { phase: VideoProgressPhase; value?: number; processedSeconds?: number; pass?: 1 | 2 };

export type VideoConversionResult = {
  file: File;
  // OPFS-backed File snapshots require the underlying entry to remain alive.
  temporaryEntry?: string;
  fileName: string;
  format: VideoOutputFormatId;
  mimeType: string;
  videoCodec: string;
  audioCodec: string | null;
  size: number;
};

export type VideoTrackProfile = {
  id: number;
  type: 'video' | 'audio' | 'other';
  codec: string;
  codecString: string | null;
  name: string | null;
  language: string;
  canDecode: boolean;
  bitrate: number | null;
  durationSeconds: number | null;
  width?: number;
  height?: number;
  rotation?: number;
  sampleRate?: number;
  channels?: number;
};

export type VideoInputProfile = {
  fileName: string;
  fileBytes: number;
  container: string;
  mimeType: string;
  durationSeconds: number | null;
  durationSource: 'metadata' | 'computed' | 'unknown';
  width: number;
  height: number;
  rotation: number;
  frameRate: number | null;
  videoCodec: string;
  videoCodecString: string | null;
  videoCanDecode: boolean;
  averageBitrate: number | null;
  trackCount: number;
  tracksTruncated: boolean;
  tracks: VideoTrackProfile[];
  outputVideoCodecs: string[];
  outputAudioCodecs: string[];
};

export type SplitOptions = { mode: 'count'; count: number } | { mode: 'interval'; seconds: number } | { mode: 'marks'; marks: number[] };
export type SplitPart = { start: number; end: number; result: VideoConversionResult };
export type SoundOptions = { mode: 'replace' | 'mix'; volume: number; originalVolume: number };
export type SpeedOptions = { factor: number; mute: boolean };
export type MergeOptions = { width: number; height: number; fit: 'contain' | 'cover' };
export type SlideshowOptions = { secondsPerPhoto: number; width: number; height: number; fit: 'contain' | 'cover' };
export type GifOptions = { time: number; duration?: number; fps: number; maxSide: number };
export type GifResult = { file: File; width: number; height: number; duration: number; frameCount: number };
export type FrameFormat = 'png' | 'jpeg';
export type FrameOptions = { time: number; format: FrameFormat };
export type FrameResult = { file: File; width: number; height: number; timestamp: number };
export type VideoWorkerRequest =
  | { type: 'probe'; jobId: string; file: File }
  | { type: 'convert'; jobId: string; file: File; format: VideoOutputFormatId; options?: VideoConversionOptions }
  | { type: 'split-video'; jobId: string; file: File; format: VideoOutputFormatId; options: SplitOptions }
  | { type: 'sound-video'; jobId: string; file: File; audio: File; format: VideoOutputFormatId; options: SoundOptions }
  | { type: 'speed-video'; jobId: string; file: File; format: VideoOutputFormatId; options: SpeedOptions }
  | { type: 'merge-video'; jobId: string; files: File[]; format: VideoOutputFormatId; options: MergeOptions }
  | { type: 'slideshow'; jobId: string; files: File[]; format: VideoOutputFormatId; options: SlideshowOptions }
  | { type: 'loop-video'; jobId: string; file: File; format: VideoOutputFormatId; repetitions: number }
  | { type: 'reverse-video'; jobId: string; file: File; format: VideoOutputFormatId }
  | { type: 'gif-to-video'; jobId: string; file: File; format: VideoOutputFormatId }
  | { type: 'video-to-gif'; jobId: string; file: File; options: GifOptions }
  | { type: 'extract-frame'; jobId: string; file: File; options: FrameOptions }
  | { type: 'cancel'; jobId: string };

export type VideoWorkerResponse =
  | { type: 'progress'; jobId: string; progress: VideoProgress }
  | { type: 'complete'; jobId: string; profile: VideoInputProfile }
  | { type: 'converted'; jobId: string; result: VideoConversionResult }
  | { type: 'split-created'; jobId: string; parts: SplitPart[] }
  | { type: 'gif-created'; jobId: string; result: GifResult }
  | { type: 'frame-extracted'; jobId: string; result: FrameResult }
  | { type: 'failed'; jobId: string; code: VideoErrorCode };

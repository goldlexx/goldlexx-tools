export type VideoErrorCode =
  | 'input-invalid'
  | 'codec-unavailable'
  | 'engine-load'
  | 'limits'
  | 'cancelled'
  | 'timeout'
  | 'worker-error';

export type VideoProgressPhase = 'engine' | 'probe' | 'tracks' | 'duration' | 'capabilities';
export type VideoProgress = { phase: VideoProgressPhase };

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

export type VideoWorkerRequest =
  | { type: 'probe'; jobId: string; file: File }
  | { type: 'cancel'; jobId: string };

export type VideoWorkerResponse =
  | { type: 'progress'; jobId: string; progress: VideoProgress }
  | { type: 'complete'; jobId: string; profile: VideoInputProfile }
  | { type: 'failed'; jobId: string; code: VideoErrorCode };

export type AudioFormat = 'wav' | 'flac' | 'mp3' | 'opus' | 'vorbis' | 'm4a';
export type AudioErrorCode = 'input-invalid' | 'codec-unavailable' | 'engine-load'
  | 'loudness-unavailable' | 'quota' | 'limits' | 'invalid-range' | 'processing' | 'cancelled' | 'timeout' | 'worker-error';
export type AudioStorage = 'opfs' | 'buffer';
export type AudioInputProfile = {
  fileName: string;
  fileBytes: number;
  durationSeconds: number;
  sampleRate: number;
  channels: number;
  codec: string;
  outputStorage: AudioStorage;
};
export type AudioWorkerRequest =
  | { type: 'probe'; jobId: string; file: File; purpose?: 'convert' | 'trim' | 'merge' | 'volume' | 'speed' | 'extract' }
  | { type: 'convert-wav'; jobId: string; file: File }
  | { type: 'convert-m4a'; jobId:string; file:File }
  | { type: 'ringtone-m4r'; jobId:string; file:File; startSeconds:number; endSeconds:number; fadeInSeconds:number; fadeOutSeconds:number }
  | { type: 'convert-flac'; jobId: string; file: File }
  | { type: 'convert-mp3'; jobId: string; file: File; bitrate?: number }
  | { type: 'convert-opus'; jobId: string; file: File; bitrate?: number }
  | { type: 'equalizer-wav'; jobId:string; file:File; gains:number[] }
  | { type: 'denoise-wav'; jobId:string; file:File; strength:number }
  | { type: 'silence-wav'; jobId: string; file: File; thresholdDb: number; minPauseSeconds: number }
  | { type: 'reverse-wav'; jobId: string; file: File }
  | { type: 'ringtone-mp3'; jobId: string; file: File; startSeconds: number; endSeconds: number; fadeInSeconds: number; fadeOutSeconds: number }
  | { type: 'trim-wav'; jobId: string; file: File; startSeconds: number; endSeconds: number; fadeInSeconds?: number; fadeOutSeconds?: number }
  | { type: 'merge-wav'; jobId: string; files: File[] }
  | { type: 'volume-wav'; jobId: string; file: File; gainDb: number; normalizePeak: boolean; normalizeLufs?: boolean; targetPeakDb: number; protectClipping: boolean }
  | { type: 'pitch-wav'; jobId: string; file: File; semitones: number }
  | { type: 'speed-wav'; jobId: string; file: File; speed: number }
  | { type: 'cancel'; jobId: string };
export type AudioProgress = {
  phase: 'engine' | 'probe' | 'process' | 'finalize';
  processedFrames: number;
  totalFrames?: number;
};
export type AudioWorkerResponse =
  | { type: 'progress'; jobId: string; progress: AudioProgress }
  | { type: 'probe-complete'; jobId: string; profile: AudioInputProfile; canConvertToWav: true }
  | { type: 'complete'; jobId: string; fileName: string; mime: 'audio/wav' | 'audio/ogg' | 'audio/mpeg' | 'audio/flac' | 'audio/mp4'; bytes: number;
      durationSeconds: number; sampleRate: number; channels: number;
      output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string };
      sourceLufs?: number; outputLufs?: number; appliedGainDb?: number; sourcePeakDb?: number; outputPeakDb?: number; clippingPrevented?: boolean }
  | { type: 'failed'; jobId: string; code: AudioErrorCode };
export type AudioResult = {
  blob: Blob;
  fileName: string;
  bytes: number;
  durationSeconds: number;
  sampleRate: number;
  channels: number;
  storage: AudioStorage;
  sourceLufs?: number; outputLufs?: number; appliedGainDb?: number;
  sourcePeakDb?: number;
  outputPeakDb?: number;
  clippingPrevented?: boolean;
  cleanup?: () => Promise<void>;
};

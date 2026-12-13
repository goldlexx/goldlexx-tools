// Type-only protocol. The processing implementation lands in A1b.
// A0 proof is deliberately not imported into the production entry.
export type AudioFormat = 'wav' | 'flac' | 'mp3' | 'opus' | 'vorbis' | 'm4a';
export type AudioOperation =
  | { kind: 'convert' }
  | { kind: 'compress'; bitrate: number }
  | { kind: 'trim'; startSeconds: number; endSeconds: number }
  | { kind: 'merge' }
  | { kind: 'gain'; factor: number }
  | { kind: 'normalize'; peak: number }
  | { kind: 'speed'; factor: number };
export type AudioErrorCode = 'input-invalid' | 'codec-unavailable' | 'engine-load'
  | 'quota' | 'limits' | 'processing' | 'cancelled';
export type AudioInputProfile = {
  durationSeconds: number;
  sampleRate: number;
  channels: number;
};
export type AudioRequest =
  | { kind: 'probe'; jobId: string; files: readonly File[] }
  | { kind: 'run'; jobId: string; files: readonly File[]; operation: AudioOperation; format: AudioFormat };
export type AudioResponse =
  | { kind: 'capabilities'; jobId: string; inputs: readonly AudioInputProfile[];
      availableOutputs: readonly AudioFormat[]; storage: 'opfs' | 'buffer' }
  | { kind: 'progress'; jobId: string; phase: 'engine' | 'probe' | 'analyze' | 'process' | 'finalize'; processedFrames: number; totalFrames?: number }
  | { kind: 'complete'; jobId: string; name: string; mime: string; bytes: number;
      durationSeconds: number; output: { kind: 'blob'; blob: Blob } | { kind: 'temporary'; key: string } }
  | { kind: 'failed'; jobId: string; code: AudioErrorCode };

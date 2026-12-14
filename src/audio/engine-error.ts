import type { AudioErrorCode } from './contracts.ts';
export class AudioEngineError extends Error {
  readonly code: AudioErrorCode;
  constructor(code: AudioErrorCode) { super(code); this.code=code; }
}

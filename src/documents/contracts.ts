import type { PlannedDocumentId } from './registry.ts';
export const MiB = 1024 * 1024;
export function isConstrainedDevice(device = globalThis.navigator): boolean {
  const memory = (device as (Navigator & { deviceMemory?: number }) | undefined)?.deviceMemory;
  const agent = device?.userAgent ?? '';
  return (memory !== undefined && memory <= 4) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(agent) ||
    (/Macintosh/i.test(agent) && device.maxTouchPoints > 1);
}
const constrainedLimits = { files: 20, pages: 300, totalBytes: 100 * MiB, resultBytes: 100 * MiB };
let constrained = isConstrainedDevice();
export const documentLimits = {
  ...(constrained ? constrainedLimits : { files: 50, pages: 2000, totalBytes: 128 * MiB, resultBytes: 128 * MiB }),
  timeoutMs: 120_000,
} as const;
export function constrainDocumentWorker() {
  // iPadOS desktop mode may only be detectable in the window.
  constrained = true;
  Object.assign(documentLimits, constrainedLimits);
}
export function documentResultLimit(operation?: DocumentOperation): number {
  if (operation === 'pdf-crop') return 80 * MiB;
  return !constrained && (operation === 'pdf-merge' || operation === 'pdf-split' || operation === 'pdf-rotate' ||
    operation === 'pdf-compress' || operation === 'pdf-compress-target') ? 256 * MiB : documentLimits.resultBytes;
}
export function documentInputLimit(operation?: DocumentOperation): number {
  return operation === 'pdf-crop' ? 64 * MiB : documentResultLimit(operation);
}
export function documentTimeout(operation: DocumentOperation): number {
  return operation === 'pdf-compress' || operation === 'pdf-compress-target' ? 360_000 : documentLimits.timeoutMs;
}
export const useFullPdfVerification = (bytes: number, pages: number) => bytes <= 10 * MiB && pages <= 50;
export const errorCodes = ['invalid-pdf','input-limit','page-limit','result-limit','password-required','signed-pdf','unsupported','engine-unavailable','worker-error','timeout','cancelled','busy','failed','invalid-range','acknowledgement-required','unsafe-structure','verification-failed','recovery-required','render-limit','no-text','copy-failed','password-invalid','password-mismatch','not-encrypted','invalid-target','overlay-invalid','overlay-image','overlay-fit'] as const;
export type DocumentErrorCode = typeof errorCodes[number];
export class DocumentError extends Error {
  readonly code: DocumentErrorCode;
  constructor(code: DocumentErrorCode) { super(code); this.code = code; this.name = 'DocumentError'; }
}
export function documentError(error: unknown): DocumentErrorCode {
  return error instanceof DocumentError ? error.code : 'failed';
}
export type DocumentStage = 'read' | 'engine' | 'process' | 'verify' | 'export';
export interface DocumentProgress { stage: DocumentStage; completed: number; total: number | null; loadedBytes?: number; totalBytes?: number }
export interface DocumentArtifact { name: string; blob: Blob; width?: number; height?: number }
// Options are typed at the operation boundary; no arbitrary CLI command is accepted.
export interface OverlayStamp { image:Blob; mode:'points'|'percent'; width:number }
export interface OverlayOptions { pages:readonly {page:number;stamp:number}[]; stamps:readonly OverlayStamp[]; angle:number;opacity:number;x:number;y:number;acknowledge:boolean }
export interface DocumentOptionsMap {
  inspect: Record<string, never>;
  'pdf-info': { forOperation?: 'pdf-merge' | 'pdf-split' | 'pdf-rotate' | 'pdf-crop' };
  'pdf-compress': { profile: 'structural' | 'jpeg90' | 'jpeg75' | 'jpeg55' };
  'pdf-compress-target': { targetBytes: number; allowLossy: boolean };
  'pdf-merge': { acknowledge: boolean };
  'pdf-split': { mode: 'extract' | 'pages' | 'ranges'; ranges: string; acknowledge: boolean };
  'pdf-to-images': { format: 'image/jpeg' | 'image/png'; dpi: number; quality: number; pages: readonly number[] };
  'pdf-organize': { pages: readonly { source: number; rotation: 0 | 90 | 180 | 270 }[]; acknowledge: boolean };
  'pdf-crop': { pages: readonly number[]; margins: readonly number[]; acknowledge: boolean };
  'pdf-rotate': { pages: readonly number[]; degrees: 90 | 180 | 270; acknowledge: boolean };
  'pdf-protect': { userPassword: string; ownerPassword: string };
  'pdf-unlock': { password: string };
  'pdf-watermark': OverlayOptions;
  'pdf-signature': OverlayOptions;
  'pdf-number': OverlayOptions;
  'pdf-text': { pages: readonly number[]; separatePages: boolean };
}
export type DocumentOperation = PlannedDocumentId | 'inspect' | 'pdf-info';
export type DocumentRequest = { [K in DocumentOperation]: { id: string; operation: K; files: readonly File[]; options: DocumentOptionsMap[K] } }[DocumentOperation];
export interface PdfPageInfo { rotation: number; width: number; height: number }
export interface PdfInputInfo { pages: readonly PdfPageInfo[] }
export type CompressionProfile = 'original' | 'structural' | 'jpeg90' | 'jpeg75' | 'jpeg55';
export interface CompressionResult { originalBytes: number; resultBytes: number; profile: CompressionProfile; status: 'smaller' | 'original' | 'already-fits' | 'met' | 'unreachable'; targetBytes?: number; imageGuards: readonly string[]; attempts: readonly {profile: CompressionProfile; size: number; accepted: boolean}[] }
export interface DocumentResult { compression?: CompressionResult; artifacts: readonly DocumentArtifact[]; pageCount?: number; documents?: readonly PdfInputInfo[]; text?: string; emptyPages?: readonly number[] }
export type DocumentCommand = { type: 'run'; job: DocumentRequest; constrained?: boolean };
export type DocumentEvent = { id: string } & (
  { type: 'progress'; progress: DocumentProgress } | { type: 'complete'; result: DocumentResult } | { type: 'error'; code: DocumentErrorCode }
);
export async function validatePdfInputs(files: readonly File[], limit?: DocumentOperation | number) {
  const maxBytes = typeof limit === 'number' ? limit : documentInputLimit(limit);
  if (!Array.isArray(files) || !files.length || files.length > documentLimits.files ||
    files.some(file => !(file instanceof File) || !file.size) || files.reduce((total, file) => total + file.size, 0) > maxBytes) {
    throw new DocumentError('input-limit');
  }
  for (const file of files) {
    // Match a versioned header in the readers' supported opening window. The
    // PDF engines still validate document structure and operation-specific rules.
    const opening = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
    if (!/%PDF-\d\.\d[ \t\r\n]/.test(opening)) throw new DocumentError('invalid-pdf');
  }
}
export function safeArtifactName(name: string) {
  const clean = name.replace(/[\\/\u0000-\u001f\u007f<>:"|?*]/g, '_').trim().replace(/^\.+/, '_');
  if (clean.length <= 160) return clean || 'document';
  const extension = clean.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? '';
  return clean.slice(0, 160 - extension.length) + extension;
}

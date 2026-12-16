import { integratedMeter } from './lufs.ts';
import type { AudioInputProfile, AudioProgress, AudioStorage } from './contracts.ts';
import { audioLimits, ceilAudioFrames, checkBaselineWav, checkInputSize, checkMergeInputs, checkTrimRange, safeAudioBaseName, isSupportedPcmRate } from './limits.ts';
import { resolveVolumeGain } from './volume-math.ts';
import { StreamingWsola } from './wsola.ts';

const TEMP_DIRECTORY = 'goldlexx-audio-temp';
type SyncHandle = {
  write(data: Uint8Array, options: { at: number }): number;
  truncate(size: number): void;
  flush(): void;
  getSize(): number;
  close(): void;
};
type OutputWriter = {
  storage: AudioStorage;
  write(data: Uint8Array, position: number): void;
  finish(): Promise<{ bytes: number; output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string } }>;
  abort(): Promise<void>;
};
import { AudioEngineError } from './engine-error.ts';
export { AudioEngineError } from './engine-error.ts';
function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new AudioEngineError('cancelled');
}
async function loadMedia() {
  try { return await import('mediabunny'); }
  catch { throw new AudioEngineError('engine-load'); }
}
async function detectOpfs(): Promise<boolean> {
  const storage = navigator.storage as unknown as { getDirectory?: () => Promise<unknown> };
  if (typeof storage.getDirectory !== 'function') return false;
  let directory: any, key = 'probe-' + crypto.randomUUID(), accessHandle: SyncHandle | undefined;
  try {
    const root: any = await storage.getDirectory();
    directory = await root.getDirectoryHandle(TEMP_DIRECTORY, { create: true });
    const file = await directory.getFileHandle(key, { create: true });
    accessHandle = await file.createSyncAccessHandle() as SyncHandle;
    accessHandle.close(); accessHandle = undefined;
    await directory.removeEntry(key);
    return true;
  } catch {
    try { accessHandle?.close(); } catch {}
    try { if (directory) await directory.removeEntry(key); } catch {}
    return false;
  }
}
function makeBufferWriter(mime: string): OutputWriter {
  const blockSize = 256 * 1024;
  const blocks: Uint8Array[] = [];
  let length = 0, closed = false;
  return {
    storage: 'buffer',
    write(data, position) {
      if (closed) throw new AudioEngineError('processing');
      if (!Number.isSafeInteger(position) || position < 0 || position + data.byteLength > audioLimits.bufferBytes) throw new AudioEngineError('limits');
      length = Math.max(length, position + data.byteLength);
      let offset = 0;
      while (offset < data.byteLength) {
        const absolute = position + offset;
        const index = Math.floor(absolute / blockSize);
        const blockOffset = absolute % blockSize;
        const count = Math.min(data.byteLength - offset, blockSize - blockOffset);
        blocks[index] ??= new Uint8Array(blockSize);
        blocks[index].set(data.subarray(offset, offset + count), blockOffset);
        offset += count;
      }
    },
    async finish() {
      closed = true;
      const parts: BlobPart[] = [];
      for (let offset = 0; offset < length; offset += blockSize) {
        const block = blocks[offset / blockSize] ?? new Uint8Array(blockSize);
        // Blob snapshots the view itself; avoid an additional full-output copy.
        parts.push(block.subarray(0, Math.min(blockSize, length - offset)) as Uint8Array<ArrayBuffer>);
      }
      const blob=new Blob(parts,{type:mime});
      blocks.length=0;parts.length=0;
      return { bytes: length, output: { kind: 'blob', blob } };
    },
    async abort() { closed = true; blocks.length = 0; length = 0; },
  };
}
async function makeOpfsWriter(jobId: string, extension: string): Promise<OutputWriter> {
  const storage = navigator.storage as unknown as { getDirectory: () => Promise<any> };
  let directory: any, access: SyncHandle | undefined;
  const key = 'job-' + jobId + '.' + extension;
  try {
    const root = await storage.getDirectory();
    directory = await root.getDirectoryHandle(TEMP_DIRECTORY, { create: true });
    const file = await directory.getFileHandle(key, { create: true });
    access = await file.createSyncAccessHandle() as SyncHandle;
    access.truncate(0);
    let closed = false;
    return {
      storage: 'opfs',
      write(data, position) {
        if (closed || !access) throw new AudioEngineError('processing');
        if (!Number.isSafeInteger(position) || position < 0 || position + data.byteLength > audioLimits.opfsBytes) throw new AudioEngineError('limits');
        const written = access.write(data, { at: position });
        if (written !== data.byteLength) throw new AudioEngineError('processing');
      },
      async finish() {
        if (!access) throw new AudioEngineError('processing');
        access.flush();
        const bytes = access.getSize();
        access.close(); access = undefined; closed = true;
        return { bytes, output: { kind: 'opfs', key } };
      },
      async abort() {
        if (!closed) { try { access?.close(); } catch {} access = undefined; closed = true; }
        await directory.removeEntry(key).catch(() => {});
      },
    };
  } catch (error) {
    try { access?.close(); } catch {}
    if (directory) await directory.removeEntry(key).catch(() => {});
    throw error;
  }
}
async function makeWriter(jobId: string, mime = 'audio/wav', extension = 'wav'): Promise<OutputWriter> {
  try { return await makeOpfsWriter(jobId, extension); }
  catch { return makeBufferWriter(mime); }
}

const MERGE_SAMPLE_RATE = 48000;
const MERGE_CHANNELS = 2;
const RESAMPLE_RADIUS = 16;
function sinc(value: number) {
  if (Math.abs(value) < 1e-8) return 1;
  const angle = Math.PI * value;
  return Math.sin(angle) / angle;
}
class StreamingMergeResampler {
  private pending = new Float32Array(0);
  private pendingStartFrame = 0;
  private inputFrames = 0;
  private outputFrames = 0;
  private readonly cutoff: number;
  constructor(private readonly inputRate: number) {
    this.cutoff = Math.min(1, MERGE_SAMPLE_RATE / inputRate) * 0.94;
  }
  get framesWritten() { return this.outputFrames; }
  push(data: Float32Array, frames: number, channels: number): Float32Array[] {
    const stereo = new Float32Array(frames * MERGE_CHANNELS);
    if (channels === 1) {
      for (let frame = 0; frame < frames; frame++) {
        const value = data[frame] ?? 0;
        stereo[frame * 2] = value;
        stereo[frame * 2 + 1] = value;
      }
    } else {
      stereo.set(data.subarray(0, frames * MERGE_CHANNELS));
    }
    if (this.inputRate === MERGE_SAMPLE_RATE) {
      this.inputFrames += frames;
      this.outputFrames += frames;
      return frames ? [stereo] : [];
    }
    const combined = new Float32Array(this.pending.length + stereo.length);
    combined.set(this.pending);
    combined.set(stereo, this.pending.length);
    this.pending = combined;
    this.inputFrames += frames;
    return this.drain(false);
  }
  finish(): Float32Array[] {
    return this.inputRate === MERGE_SAMPLE_RATE ? [] : this.drain(true);
  }
  private drain(final: boolean): Float32Array[] {
    const targetFrames = final
      ? Math.round(this.inputFrames * MERGE_SAMPLE_RATE / this.inputRate)
      : Number.POSITIVE_INFINITY;
    const chunks: Float32Array[] = [];
    let chunk = new Float32Array(4096 * MERGE_CHANNELS);
    let chunkFrames = 0;
    while (this.outputFrames < targetFrames) {
      const position = this.outputFrames * this.inputRate / MERGE_SAMPLE_RATE;
      const center = Math.floor(position);
      if (!final && center + RESAMPLE_RADIUS >= this.inputFrames) break;
      const pendingFrames = this.pending.length / MERGE_CHANNELS;
      let left = 0, right = 0, weightSum = 0;
      for (let tap = -RESAMPLE_RADIUS + 1; tap <= RESAMPLE_RADIUS; tap++) {
        const rawIndex = center + tap;
        const distance = position - rawIndex;
        if (Math.abs(distance) >= RESAMPLE_RADIUS) continue;
        const sampleIndex = Math.max(0, Math.min(this.inputFrames - 1, rawIndex));
        const relativeIndex = sampleIndex - this.pendingStartFrame;
        if (relativeIndex < 0 || relativeIndex >= pendingFrames) throw new AudioEngineError('processing');
        const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / RESAMPLE_RADIUS);
        const weight = this.cutoff * sinc(distance * this.cutoff) * window;
        const offset = relativeIndex * MERGE_CHANNELS;
        left += (this.pending[offset] ?? 0) * weight;
        right += (this.pending[offset + 1] ?? 0) * weight;
        weightSum += weight;
      }
      const divisor = Math.abs(weightSum) > 1e-12 ? weightSum : 1;
      chunk[chunkFrames * 2] = left / divisor;
      chunk[chunkFrames * 2 + 1] = right / divisor;
      chunkFrames++;
      this.outputFrames++;
      if (chunkFrames === 4096) {
        chunks.push(chunk);
        chunk = new Float32Array(4096 * MERGE_CHANNELS);
        chunkFrames = 0;
      }
    }
    if (chunkFrames) chunks.push(chunk.slice(0, chunkFrames * MERGE_CHANNELS));
    const nextPosition = this.outputFrames * this.inputRate / MERGE_SAMPLE_RATE;
    const keepFrom = Math.max(0, Math.floor(nextPosition) - RESAMPLE_RADIUS - 1);
    const availableFrames = this.pending.length / MERGE_CHANNELS;
    const dropFrames = Math.min(Math.max(0, keepFrom - this.pendingStartFrame), availableFrames);
    if (dropFrames) {
      this.pending = this.pending.slice(dropFrames * MERGE_CHANNELS);
      this.pendingStartFrame += dropFrames;
    }
    return chunks;
  }
}

export async function probeAudio(file: File, signal: AbortSignal, progress: (value: AudioProgress) => void, purpose: 'convert' | 'trim' | 'merge' | 'volume' | 'speed' | 'extract' = 'convert'): Promise<AudioInputProfile> {
  const sizeError = checkInputSize(file.size);
  if (sizeError) throw new AudioEngineError(sizeError);
  throwIfAborted(signal);
  progress({ phase: 'engine', processedFrames: 0 });
  const media = await loadMedia();
  throwIfAborted(signal);
  progress({ phase: 'probe', processedFrames: 0 });
  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats: [media.WAVE, media.MP3, media.FLAC, media.OGG, media.MP4, media.QTFF, media.MATROSKA, media.WEBM],
  });
  try {
    if (!await input.canRead()) throw new AudioEngineError('input-invalid');
    if(purpose==='extract'&&!await input.getPrimaryVideoTrack())throw new AudioEngineError('input-invalid');
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new AudioEngineError('input-invalid');
    if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
    const [sampleRate, channels, codec, metadataDuration, opfsAvailable] = await Promise.all([
      track.getSampleRate(), track.getNumberOfChannels(), track.getCodec(),
      track.getDurationFromMetadata(), detectOpfs(),
    ]);
    const outputStorage: AudioStorage = opfsAvailable ? 'opfs' : 'buffer';
    const durationSeconds = metadataDuration && metadataDuration > 0 ? metadataDuration : await track.computeDuration();
    const profile: AudioInputProfile = {
      fileName: file.name, fileBytes: file.size, durationSeconds, sampleRate, channels,
      codec: codec ?? 'unknown', outputStorage,
    };
    const error = purpose === 'convert' || purpose === 'extract'
      ? checkBaselineWav(profile, outputStorage)
      : !Number.isFinite(durationSeconds) || durationSeconds <= 0 ? 'input-invalid'
      : !(purpose==='trim'?isSupportedPcmRate(sampleRate):[44100,48000].includes(sampleRate)) || ![1, 2].includes(channels) ? 'codec-unavailable'
      : durationSeconds > 24 * 60 * 60 ? 'limits' : null;
    if (error) throw new AudioEngineError(error);
    return profile;
  } catch (error) {
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    throw new AudioEngineError('input-invalid');
  } finally { input.dispose(); }
}
export async function convertToWav(
  file: File, jobId: string, signal: AbortSignal,
  progress: (value: AudioProgress) => void,
  trimRange?: { startSeconds: number; endSeconds: number; fadeInSeconds?: number; fadeOutSeconds?: number; ringtone?: boolean },
  format: 'wav' | 'opus' | 'mp3' | 'flac' | 'm4a' = 'wav',
  bitrate = 96000,
  silence?: { thresholdDb: number; minPauseSeconds: number },
  denoise?: { strength: number },
  equalizer?: { gains: number[] },
  reverse=false,
): Promise<{ fileName: string; bytes: number; durationSeconds: number; sampleRate: number; channels: number;
  output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string }; storage: AudioStorage }> {
  const sizeError = checkInputSize(file.size);
  if (sizeError) throw new AudioEngineError(sizeError);
  throwIfAborted(signal);
  progress({ phase: 'engine', processedFrames: 0 });
  const media = await loadMedia();
  throwIfAborted(signal);
  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats: [media.WAVE, media.MP3, media.FLAC, media.OGG, media.MP4, media.QTFF, media.MATROSKA, media.WEBM],
  });
  let output: InstanceType<typeof media.Output> | undefined;
  let source: InstanceType<typeof media.AudioSampleSource> | undefined;
  let writer: OutputWriter | undefined;
  let finalized = false;
  let denoiser: import('./denoise.ts').SpeechDenoiser | undefined;
  try {
    progress({ phase: 'probe', processedFrames: 0 });
    if (!await input.canRead()) throw new AudioEngineError('input-invalid');
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new AudioEngineError('input-invalid');
    if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
    const [sampleRate, channels, codec, metadataDuration] = await Promise.all([
      track.getSampleRate(), track.getNumberOfChannels(), track.getCodec(), track.getDurationFromMetadata(),
    ]);
    const durationSeconds = metadataDuration && metadataDuration > 0 ? metadataDuration : await track.computeDuration();
    const profile = { durationSeconds, sampleRate, channels };
    if((silence||equalizer)&&![44100,48000].includes(sampleRate))throw new AudioEngineError('codec-unavailable');
    if(denoise&&(sampleRate!==48000||![1,2].includes(channels)))throw new AudioEngineError('codec-unavailable');
    if(denoise&&(!Number.isFinite(denoise.strength)||denoise.strength<0||denoise.strength>1))throw new AudioEngineError('invalid-range');
    const rangeError = trimRange ? checkTrimRange(trimRange.startSeconds, trimRange.endSeconds, durationSeconds) : null;
    if (rangeError) throw new AudioEngineError(rangeError);
    const sourceFrames = ceilAudioFrames(durationSeconds, sampleRate);
    const startFrame = trimRange ? Math.round(trimRange.startSeconds * sampleRate) : 0;
    const endFrame = trimRange ? Math.min(sourceFrames, Math.round(trimRange.endSeconds * sampleRate)) : sourceFrames;
    if (endFrame <= startFrame) throw new AudioEngineError('invalid-range');
    const outputDuration = (endFrame - startFrame) / sampleRate;
    const reverseModule=reverse?await import('./reverse.ts'):undefined;
    if(reverseModule&&(outputDuration>reverseModule.reverseMaxSeconds|| (endFrame-startFrame)*channels*4>reverseModule.reverseMaxBytes))throw new AudioEngineError('limits');
    const reverseChunks:Float32Array[]=[];
    let reverseBytes=0;
    const fadeIn = trimRange?.fadeInSeconds ?? 0, fadeOut = trimRange?.fadeOutSeconds ?? 0;
    const fadeProcessor = trimRange && (fadeIn!==0 || fadeOut!==0)
      ? (await import('./fade.ts')).createFadeProcessor(channels,sampleRate,endFrame-startFrame,fadeIn,fadeOut,trimRange.endSeconds-trimRange.startSeconds)
      : undefined;
    if(fadeProcessor===null)throw new AudioEngineError('invalid-range');
    const {StreamingResampler,encodedSampleRate}=await import('./resample.ts');
    const outputRate=encodedSampleRate(format,sampleRate);
    const resampler=outputRate===sampleRate?undefined:new StreamingResampler(sampleRate,outputRate,channels);
    if (format === 'opus') {
      if (![32000,48000,64000,96000,128000,160000,192000].includes(bitrate)) throw new AudioEngineError('invalid-range');
      if (!await media.canEncodeAudio('opus', { sampleRate:outputRate, numberOfChannels: channels, bitrate })) throw new AudioEngineError('codec-unavailable');
    }
    if (format === 'mp3') {
      if (![32000,48000,64000,96000,128000,160000,192000,256000,320000].includes(bitrate)) throw new AudioEngineError('invalid-range');
      const config = { sampleRate:outputRate, numberOfChannels: channels, bitrate };
      let supported:boolean;
      try { supported=await (await import('./mp3-encoder.ts')).enableMp3Encoder(config); }
      catch { throw new AudioEngineError('engine-load'); }
      if (!supported) throw new AudioEngineError('codec-unavailable');
    }
    if(format==='flac'){
      let supported:boolean;
      try{supported=await (await import('./flac-encoder.ts')).enableFlacEncoder({sampleRate,numberOfChannels:channels});}
      catch{throw new AudioEngineError('engine-load');}
      if(!supported)throw new AudioEngineError('codec-unavailable');
    }
    if(format==='m4a'){
      let supported:boolean;
      try{supported=await (await import('./aac-encoder.ts')).enableAacEncoder({sampleRate:outputRate,numberOfChannels:channels,bitrate:128000});}catch{throw new AudioEngineError('engine-load');}
      if(!supported)throw new AudioEngineError('codec-unavailable');
    }
    const mime = format === 'm4a' ? 'audio/mp4' : format === 'flac' ? 'audio/flac' : format === 'mp3' ? 'audio/mpeg' : format === 'opus' ? 'audio/ogg' : 'audio/wav';
    const extension = format === 'm4a' ? (trimRange?.ringtone?'m4r':'m4a') : format === 'flac' ? 'flac' : format === 'mp3' ? 'mp3' : format === 'opus' ? 'ogg' : 'wav';
    writer = await makeWriter(jobId, mime, extension);
    const profileError = checkBaselineWav({ ...profile, sampleRate:outputRate, durationSeconds: outputDuration }, writer.storage);
    if (profileError) throw new AudioEngineError(profileError);
    throwIfAborted(signal);
    output = new media.Output({
      format: format === 'm4a' ? new media.Mp4OutputFormat({fastStart:false}) : format === 'flac' ? new media.FlacOutputFormat() : format === 'mp3' ? new media.Mp3OutputFormat() : format === 'opus' ? new media.OggOutputFormat() : new media.WavOutputFormat(),
      target: new media.StreamTarget(new WritableStream<{ data: Uint8Array; position: number }>({
        write(chunk) { writer!.write(chunk.data, chunk.position); },
      })),
    });
    source = new media.AudioSampleSource(format === 'm4a' ? {codec:'aac',bitrate:128000,fullCodecString:'mp4a.40.2'} : format === 'flac' ? { codec:'flac', bitrate:media.QUALITY_HIGH } : format === 'mp3' ? { codec: 'mp3', bitrate } : format === 'opus' ? { codec: 'opus', bitrate } : { codec: 'pcm-s16' });
    output.addAudioTrack(source);
    await output.start();
    const sink = new media.AudioSampleSink(track);
    let processedFrames = 0, scannedFrames = 0;
    let remover: import('./silence-math.ts').SilenceRemover | undefined;
    if(silence){
      const {SilenceRemover,validSilenceOptions}=await import('./silence-math.ts');
      if(!validSilenceOptions(silence.thresholdDb,silence.minPauseSeconds))throw new AudioEngineError('invalid-range');
      remover=new SilenceRemover(sampleRate,channels,silence.thresholdDb,silence.minPauseSeconds);
    }
    if(denoise&&denoise.strength>0){try{denoiser=await (await import('./denoise.ts')).SpeechDenoiser.create(channels,denoise.strength,signal);}catch{if(signal.aborted)throw new AudioEngineError('cancelled');throw new AudioEngineError('engine-load');}}
    let eq: import('./equalizer.ts').AudioEqualizer | undefined;
    if(equalizer){const {AudioEqualizer,validEqGains}=await import('./equalizer.ts');if(!validEqGains(equalizer.gains))throw new AudioEngineError('invalid-range');eq=new AudioEqualizer(sampleRate,channels,equalizer.gains);}
    const emitBlock=async(data:Float32Array)=>{
      throwIfAborted(signal);
      if(!data.length)return;
      const block=new media.AudioSample({data,format:'f32',numberOfChannels:channels,sampleRate:outputRate,timestamp:processedFrames/outputRate});
      try{await source!.add(block);}finally{block.close();}
      processedFrames+=data.length/channels;
    };
    // A native AAC-LC encoder can reuse one input timestamp for multiple packets.
    // Send contiguous 1024-frame units, including across source and resampler boundaries.
    let aacBlock=format==='m4a' ? new Float32Array(1024*channels) : undefined;
    let aacUsed=0;
    const writeOutput=async(data:Float32Array)=>{
      if(!aacBlock)return emitBlock(data);
      for(let offset=0;offset<data.length;){
        throwIfAborted(signal);
        const size=Math.min(aacBlock.length-aacUsed,data.length-offset);
        aacBlock.set(data.subarray(offset,offset+size),aacUsed);
        offset+=size;
        aacUsed+=size;
        if(aacUsed===aacBlock.length){
          await emitBlock(aacBlock);
          aacBlock=new Float32Array(1024*channels);
          aacUsed=0;
        }
      }
    };
    const write=async(data:Float32Array)=>{
      if(!resampler){await writeOutput(data);return;}
      for(const block of resampler.push(data))await writeOutput(block);
    };
    const totalFrames = Math.max(1, endFrame - startFrame);
    const samples = trimRange ? sink.samples(startFrame / sampleRate, endFrame / sampleRate) : sink.samples();
    for await (const sample of samples) {
      throwIfAborted(signal);
      const sampleStartFrame = Math.round(sample.timestamp * sampleRate);
      const frameOffset = Math.max(0, startFrame - sampleStartFrame);
      const frameEnd = Math.min(sample.numberOfFrames, endFrame - sampleStartFrame);
      const frames = frameEnd - frameOffset;
      if (frames <= 0) { sample.close(); continue; }
      const data = new Float32Array(frames * channels);
      try {
        sample.copyTo(data, { format: 'f32', planeIndex: 0, frameOffset, frameCount: frames });
        if (fadeProcessor) fadeProcessor(data, sampleStartFrame + frameOffset - startFrame);
        if(reverseModule){reverseBytes+=data.byteLength;if(reverseBytes>reverseModule.reverseMaxBytes||reverseBytes/(channels*4)>reverseModule.reverseMaxSeconds*sampleRate)throw new AudioEngineError('limits');reverseChunks.push(data);}
        else await write(eq?eq.push(data):denoiser?denoiser.push(data):remover?remover.push(data):data);
      } finally { sample.close(); }
      scannedFrames += frames;
      progress({ phase: 'process', processedFrames:scannedFrames, totalFrames });
    }
    throwIfAborted(signal);
    if(reverseModule){while(reverseChunks.length){throwIfAborted(signal);await write(reverseModule.reverseFrames(reverseChunks.pop()!,channels));}}
    if(remover)await write(remover.finish());
    if(denoiser)await write(denoiser.finish());
    if(resampler)for(const block of resampler.finish())await writeOutput(block);
    if(aacBlock&&aacUsed)await emitBlock(aacBlock.subarray(0,aacUsed));
    if (processedFrames <= 0) throw new AudioEngineError('input-invalid');
    source.close();
    progress({ phase: 'finalize', processedFrames:scannedFrames, totalFrames });
    await output.finalize();
    finalized = true;
    const result = await writer.finish();
    return {
      fileName: safeAudioBaseName(file.name) + (reverse ? '-reversed' : equalizer ? '-equalized' : denoise ? '-denoised' : silence ? '-silence-removed' : trimRange ? (trimRange.ringtone ? '-ringtone' : '-trimmed') : '') + ('.' + extension), bytes: result.bytes,
      durationSeconds: processedFrames / outputRate, sampleRate:outputRate, channels,
      output: result.output, storage: writer.storage,
    };
  } catch (error) {
    if (output && !finalized) await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    if (message.includes('limit') || message.includes('too large')) throw new AudioEngineError('limits');
    if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
    throw new AudioEngineError('processing');
  } finally { denoiser?.dispose(); input.dispose(); }
}

export async function mergeToWav(
  files: File[], jobId: string, signal: AbortSignal,
  progress: (value: AudioProgress) => void,
): Promise<{ fileName: string; bytes: number; durationSeconds: number; sampleRate: number; channels: number;
  output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string }; storage: AudioStorage }> {
  const inputError = checkMergeInputs(files);
  if (inputError) throw new AudioEngineError(inputError);
  throwIfAborted(signal);
  progress({ phase: 'engine', processedFrames: 0 });
  const media = await loadMedia();
  throwIfAborted(signal);
  const formats = [media.WAVE, media.MP3, media.FLAC, media.OGG, media.MP4];
  const profiles: Array<{ sampleRate: number; channels: number; durationSeconds: number }> = [];
  let totalDuration = 0;
  for (let index = 0; index < files.length; index++) {
    throwIfAborted(signal);
    progress({ phase: 'probe', processedFrames: 0 });
    const input = new media.Input({
      source: new media.BlobSource(files[index], { maxCacheSize: 4 * 1024 ** 2 }),
      formats,
    });
    try {
      if (!await input.canRead()) throw new AudioEngineError('input-invalid');
      const track = await input.getPrimaryAudioTrack();
      if (!track) throw new AudioEngineError('input-invalid');
      if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
      const [sampleRate, channels, metadataDuration] = await Promise.all([
        track.getSampleRate(), track.getNumberOfChannels(), track.getDurationFromMetadata(),
      ]);
      const durationSeconds = metadataDuration && metadataDuration > 0 ? metadataDuration : await track.computeDuration();
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new AudioEngineError('input-invalid');
      if (![44100, 48000].includes(sampleRate) || ![1, 2].includes(channels)) throw new AudioEngineError('codec-unavailable');
      if (durationSeconds > 24 * 60 * 60) throw new AudioEngineError('limits');
      profiles.push({ sampleRate, channels, durationSeconds });
      totalDuration += durationSeconds;
    } catch (error) {
      if (error instanceof AudioEngineError) throw error;
      if (signal.aborted) throw new AudioEngineError('cancelled');
      const message = error instanceof Error ? error.message.toLowerCase() : '';
      if (message.includes('quota')) throw new AudioEngineError('quota');
      if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
      throw new AudioEngineError('input-invalid');
    } finally { input.dispose(); }
  }
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) throw new AudioEngineError('input-invalid');
  const totalFrames = Math.max(1, Math.ceil(totalDuration * MERGE_SAMPLE_RATE));
  let writer: OutputWriter | undefined;
  let output: InstanceType<typeof media.Output> | undefined;
  let source: InstanceType<typeof media.AudioSampleSource> | undefined;
  let finalized = false;
  let processedFrames = 0;
  try {
    writer = await makeWriter(jobId);
    const profileError = checkBaselineWav({
      durationSeconds: totalDuration, sampleRate: MERGE_SAMPLE_RATE, channels: MERGE_CHANNELS,
    }, writer.storage);
    if (profileError) throw new AudioEngineError(profileError);
    throwIfAborted(signal);
    output = new media.Output({
      format: new media.WavOutputFormat(),
      target: new media.StreamTarget(new WritableStream<{ data: Uint8Array; position: number }>({
        write(chunk) { writer!.write(chunk.data, chunk.position); },
      })),
    });
    source = new media.AudioSampleSource({ codec: 'pcm-s16' });
    output.addAudioTrack(source);
    await output.start();
    const addOutputBlock = async (data: Float32Array) => {
      if (!data.length) return;
      throwIfAborted(signal);
      const frames = data.length / MERGE_CHANNELS;
      const block = new media.AudioSample({
        data, format: 'f32', numberOfChannels: MERGE_CHANNELS, sampleRate: MERGE_SAMPLE_RATE,
        timestamp: processedFrames / MERGE_SAMPLE_RATE,
      });
      try { await source!.add(block); }
      finally { block.close(); }
      processedFrames += frames;
      progress({ phase: 'process', processedFrames, totalFrames });
    };
    for (let index = 0; index < files.length; index++) {
      throwIfAborted(signal);
      const input = new media.Input({
        source: new media.BlobSource(files[index], { maxCacheSize: 4 * 1024 ** 2 }),
        formats,
      });
      try {
        if (!await input.canRead()) throw new AudioEngineError('input-invalid');
        const track = await input.getPrimaryAudioTrack();
        if (!track) throw new AudioEngineError('input-invalid');
        if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
        const [sampleRate, channels] = await Promise.all([track.getSampleRate(), track.getNumberOfChannels()]);
        if (sampleRate !== profiles[index].sampleRate || channels !== profiles[index].channels) {
          throw new AudioEngineError('input-invalid');
        }
        const resampler = new StreamingMergeResampler(sampleRate);
        const sink = new media.AudioSampleSink(track);
        for await (const sample of sink.samples()) {
          throwIfAborted(signal);
          const frames = sample.numberOfFrames;
          const data = new Float32Array(frames * channels);
          try {
            sample.copyTo(data, { format: 'f32', planeIndex: 0 });
            for (const block of resampler.push(data, frames, channels)) await addOutputBlock(block);
          } finally { sample.close(); }
        }
        for (const block of resampler.finish()) await addOutputBlock(block);
      } catch (error) {
        if (error instanceof AudioEngineError) throw error;
        if (signal.aborted) throw new AudioEngineError('cancelled');
        const message = error instanceof Error ? error.message.toLowerCase() : '';
        if (message.includes('quota')) throw new AudioEngineError('quota');
        if (message.includes('limit') || message.includes('too large')) throw new AudioEngineError('limits');
        if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
        throw new AudioEngineError('processing');
      } finally { input.dispose(); }
    }
    throwIfAborted(signal);
    if (processedFrames <= 0) throw new AudioEngineError('input-invalid');
    source.close();
    progress({ phase: 'finalize', processedFrames, totalFrames });
    await output.finalize();
    finalized = true;
    const result = await writer.finish();
    return {
      fileName: safeAudioBaseName(files[0].name) + '-merged.wav', bytes: result.bytes,
      durationSeconds: processedFrames / MERGE_SAMPLE_RATE, sampleRate: MERGE_SAMPLE_RATE,
      channels: MERGE_CHANNELS, output: result.output, storage: writer.storage,
    };
  } catch (error) {
    if (output && !finalized) await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    if (message.includes('limit') || message.includes('too large')) throw new AudioEngineError('limits');
    if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
    throw new AudioEngineError('processing');
  }
}


export type AudioVolumeOptions = {
  gainDb: number;
  normalizePeak: boolean; normalizeLufs?: boolean;
  targetPeakDb: number;
  protectClipping: boolean;
};

export type AudioSpeedOptions = { speed: number; semitones?: number };
export async function speedToWav(
  file: File, jobId: string, signal: AbortSignal,
  progress: (value: AudioProgress) => void,
  options: AudioSpeedOptions,
): Promise<{ fileName: string; bytes: number; durationSeconds: number; sampleRate: number; channels: number;
  output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string }; storage: AudioStorage }> {
  const sizeError = checkInputSize(file.size);
  if (sizeError) throw new AudioEngineError(sizeError);
  if (options.semitones !== undefined && (!Number.isFinite(options.semitones) || options.semitones < -12 || options.semitones > 12 || options.speed !== 1)) throw new AudioEngineError('processing');
  if (!Number.isFinite(options.speed) || options.speed < 0.5 || options.speed > 2) throw new AudioEngineError('processing');
  throwIfAborted(signal);
  progress({ phase: 'engine', processedFrames: 0 });
  const media = await loadMedia();
  throwIfAborted(signal);
  const formats = [media.WAVE, media.MP3, media.FLAC, media.OGG, media.MP4];
  const input = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats,
  });
  let output: InstanceType<typeof media.Output> | undefined;
  let source: InstanceType<typeof media.AudioSampleSource> | undefined;
  let writer: OutputWriter | undefined;
  let finalized = false;
  try {
    progress({ phase: 'probe', processedFrames: 0 });
    if (!await input.canRead()) throw new AudioEngineError('input-invalid');
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new AudioEngineError('input-invalid');
    if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
    const [sampleRate, channels, metadataDuration] = await Promise.all([
      track.getSampleRate(), track.getNumberOfChannels(), track.getDurationFromMetadata(),
    ]);
    const durationSeconds = metadataDuration && metadataDuration > 0 ? metadataDuration : await track.computeDuration();
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new AudioEngineError('input-invalid');
    if (![44100, 48000].includes(sampleRate) || ![1, 2].includes(channels)) throw new AudioEngineError('codec-unavailable');
    if (durationSeconds > 24 * 60 * 60) throw new AudioEngineError('limits');
    const outputDuration = durationSeconds / options.speed;
    const outputFramesEstimate = Math.max(1, Math.round(outputDuration * sampleRate));
    writer = await makeWriter(jobId);
    const profileError = checkBaselineWav({ durationSeconds: outputDuration, sampleRate, channels }, writer.storage);
    if (profileError) throw new AudioEngineError(profileError);
    throwIfAborted(signal);
    output = new media.Output({
      format: new media.WavOutputFormat(),
      target: new media.StreamTarget(new WritableStream<{ data: Uint8Array; position: number }>({
        write(chunk) { writer!.write(chunk.data, chunk.position); },
      })),
    });
    source = new media.AudioSampleSource({ codec: 'pcm-s16' });
    output.addAudioTrack(source);
    await output.start();
    const processInput = new media.Input({
      source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
      formats,
    });
    let inputFrames = 0, outputFrames = 0;
    const estimatedInputFrames = Math.max(1, Math.round(durationSeconds * sampleRate));
    const pitch = options.semitones === undefined ? undefined : new (await import('./pitch-shift.ts')).StreamingPitchShift(sampleRate, channels, options.semitones, estimatedInputFrames);
    const stretcher = options.speed === 1 ? undefined : new StreamingWsola(sampleRate, channels, options.speed, estimatedInputFrames);
    const addOutputBlock = async (data: Float32Array) => {
      if (!data.length) return;
      throwIfAborted(signal);
      const frames = data.length / channels;
      const block = new media.AudioSample({
        data, format: 'f32', numberOfChannels: channels, sampleRate,
        timestamp: outputFrames / sampleRate,
      });
      try { await source!.add(block); }
      finally { block.close(); }
      outputFrames += frames;
      progress({ phase: 'process', processedFrames: outputFrames, totalFrames: outputFramesEstimate });
    };
    try {
      if (!await processInput.canRead()) throw new AudioEngineError('input-invalid');
      const processTrack = await processInput.getPrimaryAudioTrack();
      if (!processTrack) throw new AudioEngineError('input-invalid');
      if (!await processTrack.canDecode()) throw new AudioEngineError('codec-unavailable');
      const [actualRate, actualChannels] = await Promise.all([processTrack.getSampleRate(), processTrack.getNumberOfChannels()]);
      if (actualRate !== sampleRate || actualChannels !== channels) throw new AudioEngineError('input-invalid');
      const sink = new media.AudioSampleSink(processTrack);
      for await (const sample of sink.samples()) {
        throwIfAborted(signal);
        const frames = sample.numberOfFrames;
        const data = new Float32Array(frames * channels);
        try {
          sample.copyTo(data, { format: 'f32', planeIndex: 0 });
          inputFrames += frames;
          const chunks = pitch ? pitch.push(data, frames) : stretcher ? stretcher.push(data, frames) : [data];
          for (const chunk of chunks) await addOutputBlock(chunk);
        } finally { sample.close(); }
      }
      if (pitch) {
        for (const chunk of pitch.finish()) await addOutputBlock(chunk);
      } else if (stretcher) {
        for (const chunk of stretcher.finish(inputFrames)) await addOutputBlock(chunk);
      }
    } finally { processInput.dispose(); }
    throwIfAborted(signal);
    if (inputFrames <= 0 || outputFrames <= 0) throw new AudioEngineError('input-invalid');
    source.close();
    progress({ phase: 'finalize', processedFrames: outputFrames, totalFrames: outputFramesEstimate });
    await output.finalize();
    finalized = true;
    const result = await writer.finish();
    const speedLabel = String(options.speed).replace('.', 'p');
    return {
      fileName: safeAudioBaseName(file.name) + (options.semitones === undefined ? '-speed-' + speedLabel + 'x.wav' : '-pitch-' + String(options.semitones).replace('.', 'p') + 'st.wav'),
      bytes: result.bytes, durationSeconds: outputFrames / sampleRate, sampleRate, channels,
      output: result.output, storage: writer.storage,
    };
  } catch (error) {
    if (output && !finalized) await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    if (message.includes('limit') || message.includes('too large')) throw new AudioEngineError('limits');
    if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
    throw new AudioEngineError('processing');
  } finally { input.dispose(); }
}

export async function volumeToWav(
  file: File, jobId: string, signal: AbortSignal,
  progress: (value: AudioProgress) => void,
  options: AudioVolumeOptions,
): Promise<{ fileName: string; bytes: number; durationSeconds: number; sampleRate: number; channels: number;
  sourceLufs?: number; outputLufs?: number; appliedGainDb: number; sourcePeakDb: number; outputPeakDb: number; clippingPrevented: boolean;
  output: { kind: 'blob'; blob: Blob } | { kind: 'opfs'; key: string }; storage: AudioStorage }> {
  const sizeError = checkInputSize(file.size);
  if (sizeError) throw new AudioEngineError(sizeError);
  if (!Number.isFinite(options.gainDb) || options.gainDb < -24 || options.gainDb > 24 ||
      !Number.isFinite(options.targetPeakDb) || options.targetPeakDb < -12 || options.targetPeakDb > -0.1) {
    throw new AudioEngineError('processing');
  }
  throwIfAborted(signal);
  progress({ phase: 'engine', processedFrames: 0 });
  const media = await loadMedia();
  throwIfAborted(signal);
  const formats = [media.WAVE, media.MP3, media.FLAC, media.OGG, media.MP4];
  let meter: ReturnType<typeof integratedMeter> | undefined;
  let sampleRate = 0, channels = 0, durationSeconds = 0, sourcePeak = 0, analyzedFrames = 0;
  const analyzeInput = new media.Input({
    source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
    formats,
  });
  try {
    progress({ phase: 'probe', processedFrames: 0 });
    if (!await analyzeInput.canRead()) throw new AudioEngineError('input-invalid');
    const track = await analyzeInput.getPrimaryAudioTrack();
    if (!track) throw new AudioEngineError('input-invalid');
    if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
    const metadata = await Promise.all([
      track.getSampleRate(), track.getNumberOfChannels(), track.getDurationFromMetadata(),
    ]);
    sampleRate = metadata[0]; channels = metadata[1];
    durationSeconds = metadata[2] && metadata[2] > 0 ? metadata[2] : await track.computeDuration();
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new AudioEngineError('input-invalid');
    if (![44100, 48000].includes(sampleRate) || ![1, 2].includes(channels)) throw new AudioEngineError('codec-unavailable');
    if (durationSeconds > 24 * 60 * 60) throw new AudioEngineError('limits');
    const estimatedStorage: AudioStorage = await detectOpfs() ? 'opfs' : 'buffer';
    const earlyLimitError = checkBaselineWav({ durationSeconds, sampleRate, channels }, estimatedStorage);
    if (earlyLimitError) throw new AudioEngineError(earlyLimitError);
    if (options.normalizeLufs) meter = integratedMeter(sampleRate,channels);
    const sink = new media.AudioSampleSink(track);
    for await (const sample of sink.samples()) {
      throwIfAborted(signal);
      const frames = sample.numberOfFrames;
      const data = new Float32Array(frames * channels);
      try {
        sample.copyTo(data, { format: 'f32', planeIndex: 0 });
        meter?.add(data);
        for (let index = 0; index < data.length; index++) {
          const value = Math.abs(data[index] ?? 0);
          if (value > sourcePeak) sourcePeak = value;
        }
      } finally { sample.close(); }
      analyzedFrames += frames;
      progress({ phase: 'probe', processedFrames: analyzedFrames });
    }
  } catch (error) {
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
    throw new AudioEngineError('input-invalid');
  } finally { analyzeInput.dispose(); }
  if (analyzedFrames <= 0) throw new AudioEngineError('input-invalid');
  throwIfAborted(signal);
  const sourceLufs = meter?.read();
  if (sourceLufs === null) throw new AudioEngineError('loudness-unavailable');
  const gain = resolveVolumeGain(sourcePeak, options.gainDb, options.normalizePeak, options.targetPeakDb, options.protectClipping);
  if (sourceLufs !== undefined) {
    const wanted = 10 ** ((-16-sourceLufs)/20);
    const safe = Math.min(10 ** (24/20), 10 ** (-1/20)/sourcePeak);
    gain.appliedGain = Math.min(wanted,safe);
    gain.outputPeakDb = 20*Math.log10(sourcePeak*gain.appliedGain);
    gain.clippingPrevented = wanted > safe;
    meter = integratedMeter(sampleRate,channels);
  }
  let writer: OutputWriter | undefined;
  let output: InstanceType<typeof media.Output> | undefined;
  let source: InstanceType<typeof media.AudioSampleSource> | undefined;
  let finalized = false, processedFrames = 0;
  try {
    writer = await makeWriter(jobId);
    const profileError = checkBaselineWav({ durationSeconds, sampleRate, channels }, writer.storage);
    if (profileError) throw new AudioEngineError(profileError);
    throwIfAborted(signal);
    output = new media.Output({
      format: new media.WavOutputFormat(),
      target: new media.StreamTarget(new WritableStream<{ data: Uint8Array; position: number }>({
        write(chunk) { writer!.write(chunk.data, chunk.position); },
      })),
    });
    source = new media.AudioSampleSource({ codec: 'pcm-s16' });
    output.addAudioTrack(source);
    await output.start();
    const processInput = new media.Input({
      source: new media.BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
      formats,
    });
    try {
      if (!await processInput.canRead()) throw new AudioEngineError('input-invalid');
      const track = await processInput.getPrimaryAudioTrack();
      if (!track) throw new AudioEngineError('input-invalid');
      if (!await track.canDecode()) throw new AudioEngineError('codec-unavailable');
      const [actualRate, actualChannels] = await Promise.all([track.getSampleRate(), track.getNumberOfChannels()]);
      if (actualRate !== sampleRate || actualChannels !== channels) throw new AudioEngineError('input-invalid');
      const sink = new media.AudioSampleSink(track);
      for await (const sample of sink.samples()) {
        throwIfAborted(signal);
        const frames = sample.numberOfFrames;
        const data = new Float32Array(frames * channels);
        try {
          sample.copyTo(data, { format: 'f32', planeIndex: 0 });
          for (let index = 0; index < data.length; index++) {
            let value = (data[index] ?? 0) * gain.appliedGain;
            if (meter) {
              if (!Number.isFinite(value) || Math.abs(value)>10**(-1/20)+1e-6) throw new AudioEngineError('processing');
            } else if (options.protectClipping) {
              const ceiling = 0.9885530946569389;
              value = Math.max(-ceiling, Math.min(ceiling, value));
            } else {
              value = Math.max(-1, Math.min(1, value));
            }
            data[index] = value;
          }
          meter?.add(data);
          const block = new media.AudioSample({
            data, format: 'f32', numberOfChannels: channels, sampleRate,
            timestamp: processedFrames / sampleRate,
          });
          try { await source.add(block); }
          finally { block.close(); }
        } finally { sample.close(); }
        processedFrames += frames;
        progress({ phase: 'process', processedFrames });
      }
    } finally { processInput.dispose(); }
    throwIfAborted(signal);
    if (processedFrames <= 0 || (meter && processedFrames !== analyzedFrames)) throw new AudioEngineError('input-invalid');
    source.close();
    progress({ phase: 'finalize', processedFrames });
    await output.finalize();
    finalized = true;
    const result = await writer.finish();
    return {
      fileName: safeAudioBaseName(file.name) + (meter ? '-lufs' : options.normalizePeak ? '-normalized' : '-volume') + '.wav',
      bytes: result.bytes, durationSeconds: processedFrames / sampleRate, sampleRate, channels,
      appliedGainDb: gain.appliedGain === 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(gain.appliedGain),
      sourceLufs, outputLufs: meter?.read() ?? undefined,
      sourcePeakDb: gain.sourcePeakDb, outputPeakDb: gain.outputPeakDb,
      clippingPrevented: gain.clippingPrevented,
      output: result.output, storage: writer.storage,
    };
  } catch (error) {
    if (output && !finalized) await output.cancel().catch(() => {});
    await writer?.abort().catch(() => {});
    if (error instanceof AudioEngineError) throw error;
    if (signal.aborted) throw new AudioEngineError('cancelled');
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('quota')) throw new AudioEngineError('quota');
    if (message.includes('limit') || message.includes('too large')) throw new AudioEngineError('limits');
    if (message.includes('decode') || message.includes('unsupported')) throw new AudioEngineError('codec-unavailable');
    throw new AudioEngineError('processing');
  }
}

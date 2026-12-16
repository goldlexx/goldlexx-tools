import { bindDrop, required } from '../ui/dom.ts';
import { VideoDispatcher, VideoError } from './dispatcher.ts';
import type { VideoInputProfile, VideoProgress } from './contracts.ts';

type Copy = {
  noFile: string; loading: string; probe: string; tracks: string; duration: string; capabilities: string;
  durationComputed: string; ready: string; cancelled: string; invalid: string; unsupported: string; engine: string; limits: string;
  timeout: string; worker: string; unknown: string; supported: string; unsupportedDecode: string;
  videoTrack: string; audioTrack: string; otherTrack: string; trackCount: (n: number) => string;
  truncated: string; noTracks: string;
};

const copy: Record<'ru' | 'en', Copy> = {
  ru: {
    noFile: 'Сначала выберите видеофайл.', loading: 'Загружаем видеодвижок…', probe: 'Проверяем контейнер и дорожки…',
    tracks: 'Читаем параметры дорожек…', duration: 'Определяем длительность…', capabilities: 'Проверяем возможности кодеков…',
    durationComputed: ' (вычислено)',
    ready: 'Видео проверено. Файл остался на вашем устройстве.', cancelled: 'Проверка отменена.',
    invalid: 'Не удалось прочитать видео. Проверьте формат и целостность файла.',
    unsupported: 'Не удалось определить поддерживаемый видеоконтейнер или дорожку.',
    engine: 'Не удалось загрузить видеодвижок. Обновите страницу и повторите попытку.',
    limits: 'Файл пустой или превышает текущий лимит 8 ГиБ.',
    timeout: 'Проверка заняла слишком много времени. Попробуйте файл меньшего размера.',
    worker: 'Видеодвижок завершился с ошибкой. Обновите страницу и повторите попытку.',
    unknown: 'Не определено', supported: 'Поддерживается', unsupportedDecode: 'Браузер не декодирует эту дорожку',
    videoTrack: 'Видео', audioTrack: 'Аудио', otherTrack: 'Другая',
    trackCount: n => 'Всего дорожек: ' + n, truncated: 'Показаны первые дорожки; полный список слишком велик.',
    noTracks: 'Дорожки не найдены.',
  },
  en: {
    noFile: 'Choose a video file first.', loading: 'Loading the video engine…', probe: 'Checking the container and tracks…',
    tracks: 'Reading track details…', duration: 'Checking the duration…', capabilities: 'Checking codec capabilities…',
    durationComputed: ' (computed)',
    ready: 'Video inspected. The file stayed on your device.', cancelled: 'Inspection cancelled.',
    invalid: 'Could not read this video. Check its format and file integrity.',
    unsupported: 'Could not identify a supported video container or video track.',
    engine: 'Could not load the video engine. Reload the page and try again.',
    limits: 'The file is empty or exceeds the current 8 GiB limit.',
    timeout: 'Inspection took too long. Try a smaller file.',
    worker: 'The video engine stopped unexpectedly. Reload the page and try again.',
    unknown: 'Unknown', supported: 'Supported', unsupportedDecode: 'This browser cannot decode this track',
    videoTrack: 'Video', audioTrack: 'Audio', otherTrack: 'Other',
    trackCount: n => 'Total tracks: ' + n, truncated: 'Only the first tracks are shown; the complete list is too large.',
    noTracks: 'No tracks found.',
  },
};

const codecNames: Record<string, string> = {
  avc: 'H.264 / AVC', hevc: 'H.265 / HEVC', vp8: 'VP8', vp9: 'VP9', av1: 'AV1',
  prores: 'Apple ProRes', aac: 'AAC', opus: 'Opus', vorbis: 'Vorbis', mp3: 'MP3',
};

function codecLabel(codec: string) { return codecNames[codec] ?? codec.toUpperCase(); }
function formatBytes(bytes: number, lang: 'ru' | 'en') {
  const units = ['Б', 'КиБ', 'МиБ', 'ГиБ'];
  const enUnits = ['B', 'KiB', 'MiB', 'GiB'];
  let value = bytes, index = 0;
  while (value >= 1024 && index < 3) { value /= 1024; index++; }
  return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 2 }).format(value) + ' ' + (lang === 'ru' ? units[index] : enUnits[index]);
}
function formatDuration(seconds: number | null, lang: 'ru' | 'en') {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return lang === 'ru' ? 'Не определено' : 'Unknown';
  const totalMilliseconds = Math.max(0, Math.round(seconds * 1000));
  const whole = Math.floor(totalMilliseconds / 1000);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  const ms = totalMilliseconds % 1000;
  const clock = [hours, minutes, rest].map((n, i) => i === 0 && hours === 0 ? String(n) : String(n).padStart(2, '0')).join(':');
  return clock + (ms ? '.' + String(ms).padStart(3, '0') : '');
}
function formatBitrate(value: number | null, lang: 'ru' | 'en') {
  if (!value || !Number.isFinite(value) || value <= 0) return lang === 'ru' ? 'Не определено' : 'Unknown';
  return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 2 }).format(value / 1_000_000) + ' Mbps';
}
function setText(id: string, value: string) { required(id).textContent = value; }

function renderTracks(profile: VideoInputProfile, lang: 'ru' | 'en', t: Copy) {
  const list = required<HTMLUListElement>('video-track-list');
  list.replaceChildren();
  for (const track of profile.tracks) {
    const item = document.createElement('li');
    const heading = document.createElement('strong');
    const detail = document.createElement('small');
    const type = track.type === 'video' ? t.videoTrack : track.type === 'audio' ? t.audioTrack : t.otherTrack;
    heading.textContent = type + ' #' + track.id + ' · ' + codecLabel(track.codec);
    const parts: (string | null)[] = [track.name, track.language !== 'und' ? track.language : null, track.canDecode ? t.supported : t.unsupportedDecode];
    if (track.width && track.height) parts.push(track.width + ' × ' + track.height);
    if (track.sampleRate) parts.push(new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US').format(track.sampleRate) + ' Hz');
    if (track.channels) parts.push(track.channels + (lang === 'ru' ? ' кан.' : ' ch'));
    if (track.bitrate) parts.push(formatBitrate(track.bitrate, lang));
    detail.textContent = parts.filter(Boolean).join(' · ');
    item.append(heading, detail);
    list.append(item);
  }
  if (!profile.tracks.length) {
    const item = document.createElement('li');
    item.textContent = t.noTracks;
    list.append(item);
  }
  const note = required<HTMLElement>('video-track-note');
  note.hidden = !profile.tracksTruncated;
  note.textContent = profile.tracksTruncated ? t.truncated : '';
}

function renderProfile(profile: VideoInputProfile, lang: 'ru' | 'en', t: Copy, previewUrl: string) {
  const unknown = t.unknown;
  setText('video-info-name', profile.fileName);
  setText('video-info-size', formatBytes(profile.fileBytes, lang));
  setText('video-info-container', profile.container || unknown);
  setText('video-info-mime', profile.mimeType || unknown);
  setText('video-info-duration', formatDuration(profile.durationSeconds, lang) + (profile.durationSource === 'computed' ? t.durationComputed : ''));
  setText('video-info-resolution', profile.width && profile.height ? profile.width + ' × ' + profile.height + ' px' : unknown);
  setText('video-info-fps', profile.frameRate ? new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 3 }).format(profile.frameRate) + ' FPS' : unknown);
  setText('video-info-rotation', profile.rotation + '°');
  setText('video-info-codec', codecLabel(profile.videoCodec) + (profile.videoCodecString ? ' · ' + profile.videoCodecString : ''));
  setText('video-info-decode', profile.videoCanDecode ? t.supported : t.unsupportedDecode);
  setText('video-info-bitrate', formatBitrate(profile.averageBitrate, lang));
  setText('video-info-track-count', t.trackCount(profile.trackCount));
  renderTracks(profile, lang, t);
  setText('video-capability-video', profile.outputVideoCodecs.length ? profile.outputVideoCodecs.map(codecLabel).join(' · ') : (lang === 'ru' ? 'Подходящие кодеки не обнаружены.' : 'No compatible codecs detected.'));
  setText('video-capability-audio', profile.outputAudioCodecs.length ? profile.outputAudioCodecs.map(codecLabel).join(' · ') : (lang === 'ru' ? 'Подходящие кодеки не обнаружены.' : 'No compatible codecs detected.'));
  required('video-file-info').hidden = false;
  required('video-preview-panel').hidden = false;
  required<HTMLVideoElement>('video-preview').src = previewUrl;
}

function errorMessage(error: unknown, t: Copy) {
  if (!(error instanceof VideoError)) return t.invalid;
  switch (error.code) {
    case 'cancelled': return t.cancelled;
    case 'engine-load': return t.engine;
    case 'limits': return t.limits;
    case 'timeout': return t.timeout;
    case 'worker-error': return t.worker;
    case 'codec-unavailable': return t.unsupported;
    default: return t.invalid;
  }
}

export function bindVideoInspector(lang: 'ru' | 'en') {
  const input = document.getElementById('video-file') as HTMLInputElement | null;
  if (!input) return;

  const t = copy[lang];
  const dispatcher = new VideoDispatcher();
  const picker = required('video-file-picker');
  const status = required<HTMLElement>('video-status');
  const progress = required<HTMLProgressElement>('video-progress');
  const cancel = required<HTMLButtonElement>('video-cancel');
  const preview = required<HTMLVideoElement>('video-preview');
  let active: AbortController | undefined;
  let previewUrl: string | undefined;

  const releasePreview = () => {
    preview.pause();
    preview.removeAttribute('src');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  };
  const setStatus = (message: string, state: 'working' | 'ready' | 'error' | 'idle') => {
    status.textContent = message;
    status.dataset.state = state;
  };
  const phaseLabel = (progressValue: VideoProgress) => ({
    engine: t.loading, probe: t.probe, tracks: t.tracks, duration: t.duration, capabilities: t.capabilities,
    convert: t.probe, finalize: t.probe,
  })[progressValue.phase];

  const inspect = async (file: File) => {
    active?.abort();
    releasePreview();
    required('video-file-info').hidden = true;
    required('video-preview-panel').hidden = true;
    if (!file) { setStatus(t.noFile, 'error'); return; }
    const controller = new AbortController();
    active = controller;
    cancel.hidden = false;
    progress.hidden = false;
    progress.removeAttribute('value');
    setStatus(t.probe, 'working');
    input.disabled = true;
    try {
      const profile = await dispatcher.probe(file, controller.signal, value => setStatus(phaseLabel(value), 'working'));
      if (controller.signal.aborted) return;
      previewUrl = URL.createObjectURL(file);
      renderProfile(profile, lang, t, previewUrl);
      setStatus(t.ready, 'ready');
    } catch (error) {
      if (!controller.signal.aborted || (error instanceof VideoError && error.code !== 'cancelled')) {
        setStatus(errorMessage(error, t), 'error');
      } else {
        setStatus(t.cancelled, 'idle');
      }
    } finally {
      if (active === controller) active = undefined;
      cancel.hidden = true;
      progress.hidden = true;
      input.disabled = false;
    }
  };

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) void inspect(file);
  });
  bindDrop(picker, files => {
    const file = files[0];
    if (!file || input.disabled) return;
    const selection = new DataTransfer();
    selection.items.add(file);
    input.files = selection.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  cancel.addEventListener('click', () => active?.abort());
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    active?.abort();
    dispatcher.dispose();
    releasePreview();
  }, { once: true });
}

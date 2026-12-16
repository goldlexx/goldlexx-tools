import { preserveOutput } from '../format-links.ts';
import { overlayPreview } from './overlay-preview.ts';
import { bindDrop, required } from '../ui/dom.ts';
import { VideoDispatcher, VideoError } from './dispatcher.ts';
import { releaseVideoOutput } from './output-storage.ts';
import { isValidVideoResize } from './resize-options.ts';
import { isValidVideoTransform } from './transform-options.ts';
import type { VideoCompressionLevel, VideoOutputFormatId, VideoProgress, VideoTrimRange, VideoResize, VideoCrop, VideoTransform } from './contracts.ts';

type Copy = {
  converterNoFile: string;
  converterSelected: string;
  converterWorking: string;
  converterProgress: (n: number) => string;
  converterFinalizing: string;
  converterReady: string;
  converterCancelled: string;
  converterInvalid: string;
  converterCodec: string;
  converterTracks: string;
  converterStorage: string;
  converterQuota: string;
  converterOutputLimit: string;
  converterTimeout: string;
  converterWorker: string;
  converterFailed: string;
  engine: string;
  limits: string;
  converterDownload: string;
  audioTrack: string;
};

const copy: Record<'ru' | 'en', Copy> = {
  ru: {
    converterNoFile: 'Сначала выберите видеофайл.',
    converterSelected: 'Файл выбран. Выберите формат и запустите конвертацию.',
    converterWorking: 'Подготавливаем конвертацию…',
    converterProgress: n => 'Конвертация: ' + n + '%',
    converterFinalizing: 'Сохраняем результат…',
    converterReady: 'Готово. Скачайте результат на устройство.',
    converterCancelled: 'Конвертация отменена.',
    converterInvalid: 'Не удалось прочитать видео. Проверьте формат и целостность файла.',
    converterCodec: 'Браузер не может декодировать исходную дорожку или создать нужный кодек для выбранного формата. Попробуйте другой формат результата (например, WebM вместо MP4) или другой браузер.',
    converterTracks: 'Выбранный формат не может сохранить все дорожки. Попробуйте другой формат.',
    converterStorage: 'Для этого файла нужно потоковое временное хранилище OPFS. В текущем браузере оно недоступно; попробуйте файл до 64 МБ или другой браузер.',
    converterQuota: 'Недостаточно свободного места в браузерном хранилище. Освободите место и повторите попытку.',
    converterOutputLimit: 'Результат превысил безопасный лимит размера.',
    converterTimeout: 'Конвертация заняла слишком много времени. Попробуйте файл меньшего размера.',
    converterWorker: 'Видеодвижок завершился с ошибкой. Обновите страницу и повторите попытку.',
    converterFailed: 'Не удалось завершить конвертацию. Попробуйте другой формат или файл.',
    engine: 'Не удалось загрузить видеодвижок. Обновите страницу и повторите попытку.',
    limits: 'Файл пустой или превышает текущий лимит 8 ГБ.',
    converterDownload: 'Скачать результат',
    audioTrack: 'Аудиодорожка',
  },
  en: {
    converterNoFile: 'Choose a video file first.',
    converterSelected: 'File selected. Choose a format and start the conversion.',
    converterWorking: 'Preparing conversion…',
    converterProgress: n => 'Converting: ' + n + '%',
    converterFinalizing: 'Saving the result…',
    converterReady: 'Done. Download the result to your device.',
    converterCancelled: 'Conversion cancelled.',
    converterInvalid: 'Could not read this video. Check its format and file integrity.',
    converterCodec: 'This browser cannot decode a source track or create the codec required by the selected format. Try another output format (for example, WebM instead of MP4) or another browser.',
    converterTracks: 'The selected format cannot preserve every track. Try another format.',
    converterStorage: 'This file requires OPFS streaming storage, which is unavailable in this browser. Try a file up to 64 MB or another browser.',
    converterQuota: 'There is not enough free browser storage. Free up space and try again.',
    converterOutputLimit: 'The result exceeded the safe output size limit.',
    converterTimeout: 'Conversion took too long. Try a smaller file.',
    converterWorker: 'The video engine stopped unexpectedly. Reload the page and try again.',
    converterFailed: 'Could not complete the conversion. Try another format or file.',
    engine: 'Could not load the video engine. Reload the page and try again.',
    limits: 'The file is empty or exceeds the current 8 GB limit.',
    converterDownload: 'Download result',
    audioTrack: 'Audio track',
  },
};

function formatBytes(bytes: number, lang: 'ru' | 'en') {
  const units = lang === 'ru' ? ['Б', 'КБ', 'МБ', 'ГБ'] : ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 2 }).format(value) + ' ' + units[index];
}

function codecLabel(codec: string | null, lang: 'ru' | 'en') {
  if (!codec) return lang === 'ru' ? 'Нет дорожки' : 'No track';
  const names: Record<string, string> = {
    avc: 'H.264 / AVC', aac: 'AAC', vp9: 'VP9', vp8: 'VP8', opus: 'Opus', vorbis: 'Vorbis',
  };
  return names[codec] ?? codec.toUpperCase();
}

function setText(id: string, value: string) {
  required(id).textContent = value;
}

function errorMessage(error: unknown, t: Copy) {
  if (!(error instanceof VideoError)) return t.converterFailed;
  switch (error.code) {
    case 'cancelled': return t.converterCancelled;
    case 'engine-load': return t.engine;
    case 'limits': return t.limits;
    case 'timeout': return t.converterTimeout;
    case 'worker-error': return t.converterWorker;
    case 'input-invalid': return t.converterInvalid;
    case 'codec-unavailable': return t.converterCodec;
    case 'tracks-unavailable': return t.converterTracks;
    case 'storage-unavailable': return t.converterStorage;
    case 'storage-quota': return t.converterQuota;
    case 'output-limit': return t.converterOutputLimit;
    default: return t.converterFailed;
  }
}

function phaseLabel(value: VideoProgress, t: Copy) {
  if (value.phase === 'convert' && value.value !== undefined) {
    return t.converterProgress(Math.round(Math.min(1, Math.max(0, value.value)) * 100));
  }
  if (value.phase === 'finalize') return t.converterFinalizing;
  return t.converterWorking;
}

export function bindVideoConverter(lang: 'ru' | 'en') {
  const input = document.getElementById('video-converter-file') as HTMLInputElement | null;
  if (!input) return;

  const quality = document.getElementById('video-compression-quality') as HTMLSelectElement | null;
  const trimStart = document.getElementById('video-trim-start') as HTMLInputElement | null;
  const trimEnd = document.getElementById('video-trim-end') as HTMLInputElement | null;
  const source = document.getElementById('video-trim-source') as HTMLVideoElement | null;
  const layer = document.querySelector<HTMLFieldSetElement>('#overlay');
  const useStart = document.getElementById('video-trim-use-start') as HTMLButtonElement | null;
  const useEnd = document.getElementById('video-trim-use-end') as HTMLButtonElement | null;
  const trimInvalid = lang === 'ru' ? 'Проверьте начало и конец: диапазон должен находиться внутри видео, а конец — быть позже начала.' : 'Check start and end: the range must be within the video and the end must be after the start.';
  const cropFields = (['left', 'top', 'width', 'height'] as const).map(key => document.getElementById('video-crop-' + key) as HTMLInputElement | null);
  const cropSource = document.getElementById('video-crop-source') as HTMLVideoElement | null;
  const cropCanvas = document.getElementById('video-crop-area') as HTMLCanvasElement | null;
  const cropInvalid = lang === 'ru' ? 'Укажите целые координаты и чётные размеры области внутри кадра.' : 'Enter integer offsets and even dimensions within the frame.';
  const resizeWidth = document.getElementById('video-resize-width') as HTMLInputElement | null;
  const resizeHeight = document.getElementById('video-resize-height') as HTMLInputElement | null;
  const resizeFit = document.getElementById('video-resize-fit') as HTMLSelectElement | null;
  const resizePreset = document.getElementById('video-resize-preset') as HTMLSelectElement | null;
  const resizeInvalid = lang === 'ru' ? 'Укажите чётные размеры в допустимых пределах (до 4096 пикселей по стороне и до 8 847 360 пикселей на кадр).' : 'Enter even dimensions within the limits (4096 pixels per side and 8,847,360 pixels per frame).';
  const rotateAngle = document.getElementById('video-rotate-angle') as HTMLSelectElement | null;
  const rotateMirror = document.getElementById('video-rotate-mirror') as HTMLSelectElement | null;
  const transformInvalid = lang === 'ru' ? 'Выберите поворот или отражение.' : 'Choose a rotation or flip.';
  const soundFile = document.getElementById('video-sound-file') as HTMLInputElement | null;
  const soundMode = document.getElementById('video-sound-mode') as HTMLSelectElement | null;
  const soundVolume = document.getElementById('video-sound-volume') as HTMLInputElement | null;
  const originalVolume = document.getElementById('video-sound-original') as HTMLInputElement | null;
  const speedFactor = document.getElementById('video-speed-factor') as HTMLSelectElement | null;
  const speedAudio = document.getElementById('video-speed-audio') as HTMLSelectElement | null;
  const loopCount = document.getElementById('video-loop-count') as HTMLSelectElement | null;
  const reverse = Boolean(document.getElementById('video-reverse-hint'));
  const gifVideo = Boolean(document.getElementById('gif-video-hint'));
  const gifSource = document.getElementById('video-gif-source') as HTMLImageElement | null;
  const removeAudio = Boolean(document.getElementById('video-mute-hint'));
  const t = soundFile ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Выберите видео и аудиофайл, настройте звук.', converterWorking: 'Подготавливаем звук…', converterProgress: (n: number) => 'Обработка: ' + n + '%', limits: 'Превышен лимит размера, разрешения или 120 секунд видео.', converterInvalid: 'Не удалось прочитать видео или аудио.', converterFailed: 'Не удалось добавить звук.' } : { converterSelected: 'Choose video and audio files and adjust sound.', converterWorking: 'Preparing audio…', converterProgress: (n: number) => 'Processing: ' + n + '%', limits: 'File size, resolution or 120-second limit exceeded.', converterInvalid: 'Could not read video or audio.', converterFailed: 'Could not add audio.' }) } : speedFactor ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Выберите скорость и поведение звука.', converterWorking: 'Подготавливаем изменение скорости…', converterProgress: (n: number) => 'Обработка: ' + n + '%', limits: 'Превышен лимит 32 МБ исходника, разрешения или 120 секунд результата.', converterFailed: 'Не удалось изменить скорость видео.' } : { converterSelected: 'Choose speed and audio behavior.', converterWorking: 'Preparing speed change…', converterProgress: (n: number) => 'Processing: ' + n + '%', limits: 'Input exceeds 32 MB, resolution limits or 120 seconds of output.', converterFailed: 'Could not change video speed.' }) } : loopCount ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Выберите количество воспроизведений и формат.', converterWorking: 'Подготавливаем зацикливание…', converterProgress: (n: number) => 'Обработка: ' + n + '%', limits: 'Превышен лимит 32 МБ исходника или 120 секунд результата.', converterFailed: 'Не удалось создать зацикленное видео.' } : { converterSelected: 'Choose the number of plays and format.', converterWorking: 'Preparing loop…', converterProgress: (n: number) => 'Processing: ' + n + '%', limits: 'Input exceeds 32 MB or output exceeds 120 seconds.', converterFailed: 'Could not create the looped video.' }) } : reverse ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Выберите формат результата без звука.', converterWorking: 'Подготавливаем реверс…', converterProgress: (n: number) => 'Реверс: ' + n + '%', limits: 'Видео превышает лимит длительности 30 секунд или допустимый размер/разрешение.', converterFailed: 'Не удалось развернуть видео. Попробуйте другой формат.' } : { converterSelected: 'File selected. Choose the silent output format.', converterWorking: 'Preparing reverse…', converterProgress: (n: number) => 'Reversing: ' + n + '%', limits: 'Video exceeds the 30-second limit or supported file size/resolution.', converterFailed: 'Could not reverse the video. Try another format.' }) } : gifVideo ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'GIF выбран. Выберите формат видео.', converterInvalid: 'Не удалось прочитать GIF.', converterCodec: 'Браузер не поддерживает декодирование GIF или выбранный видеокодек.', limits: 'GIF превышает лимит размера, длительности или количества кадров.' } : { converterSelected: 'GIF selected. Choose the output video format.', converterInvalid: 'Could not read the GIF.', converterCodec: 'The browser cannot decode GIF or encode the selected video codec.', limits: 'GIF exceeds the size, duration or frame count limit.' }) } : removeAudio ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Выберите формат результата.', converterWorking: 'Подготавливаем удаление звука…', converterProgress: (n: number) => 'Удаление звука: ' + n + '%', converterCancelled: 'Обработка отменена.', converterFailed: 'Не удалось удалить звук. Попробуйте другой формат.' } : { converterSelected: 'File selected. Choose the output format.', converterWorking: 'Preparing audio removal…', converterProgress: (n: number) => 'Removing audio: ' + n + '%', converterCancelled: 'Processing cancelled.', converterFailed: 'Could not remove audio. Try another format.' }) } : rotateAngle ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Укажите поворот и отражение.', converterWorking: 'Подготавливаем обработку…', converterProgress: (n: number) => 'Обработка: ' + n + '%', converterCancelled: 'Обработка отменена.', converterFailed: 'Не удалось обработать видео. Попробуйте другой формат.' } : { converterSelected: 'File selected. Choose rotation and flip.', converterWorking: 'Preparing processing…', converterProgress: (n: number) => 'Processing: ' + n + '%', converterCancelled: 'Processing cancelled.', converterFailed: 'Could not process video. Try another format.' }) } : resizeWidth ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Укажите разрешение.', converterWorking: 'Подготавливаем изменение разрешения…', converterProgress: (n: number) => 'Обработка: ' + n + '%', converterCancelled: 'Обработка отменена.', converterFailed: 'Не удалось изменить разрешение. Попробуйте меньший размер или другой формат.' } : { converterSelected: 'File selected. Set output dimensions.', converterWorking: 'Preparing resize…', converterProgress: (n: number) => 'Resizing: ' + n + '%', converterCancelled: 'Resizing cancelled.', converterFailed: 'Could not resize the video. Try smaller dimensions or another format.' }) } : cropSource ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Укажите область кадра.', converterWorking: 'Подготавливаем кадрирование…', converterProgress: (n: number) => 'Кадрирование: ' + n + '%', converterCancelled: 'Кадрирование отменено.', converterFailed: 'Не удалось кадрировать видео. Попробуйте другой формат.' } : { converterSelected: 'File selected. Set the crop rectangle.', converterWorking: 'Preparing cropping…', converterProgress: (n: number) => 'Cropping: ' + n + '%', converterCancelled: 'Cropping cancelled.', converterFailed: 'Could not crop the video. Try another format.' }) } : trimStart ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Укажите начало и конец.', converterWorking: 'Подготавливаем обрезку…', converterProgress: (n: number) => 'Обрезка: ' + n + '%', converterCancelled: 'Обрезка отменена.', converterFailed: 'Не удалось обрезать видео. Попробуйте другой формат.' } : { converterSelected: 'File selected. Set start and end times.', converterWorking: 'Preparing trimming…', converterProgress: (n: number) => 'Trimming: ' + n + '%', converterCancelled: 'Trimming cancelled.', converterFailed: 'Could not trim the video. Try another format.' }) } : quality ? { ...copy[lang], ...(lang === 'ru' ? { converterSelected: 'Файл выбран. Укажите качество и формат.', converterWorking: 'Подготавливаем сжатие…', converterProgress: (n: number) => 'Сжатие: ' + n + '%', converterCancelled: 'Сжатие отменено.', converterFailed: 'Не удалось сжать видео. Попробуйте другое качество или формат.' } : { converterSelected: 'File selected. Choose quality and format.', converterWorking: 'Preparing compression…', converterProgress: (n: number) => 'Compressing: ' + n + '%', converterCancelled: 'Compression cancelled.', converterFailed: 'Could not compress video. Try another quality level or format.' }) } : copy[lang];
  const dispatcher = new VideoDispatcher();
  const picker = required('video-converter-picker');
  const format = required<HTMLSelectElement>('video-converter-format');
  if(location.pathname.endsWith('/converter/')) preserveOutput(['mp4','webm']);
  if(location.pathname.endsWith('/converter/')){
    if(location.hash==='#output-webm') format.value='webm';
    if(location.hash==='#output-mp4') format.value='mp4';
  }
  const start = required<HTMLButtonElement>('video-converter-start');
  const cancel = required<HTMLButtonElement>('video-converter-cancel');
  const progress = required<HTMLProgressElement>('video-converter-progress');
  const status = required<HTMLElement>('video-converter-status');
  const details = required<HTMLElement>('video-converter-file-details');
  const resultPanel = required<HTMLElement>('video-converter-result');
  const preview = required<HTMLVideoElement>('video-converter-preview');
  const download = required<HTMLAnchorElement>('video-converter-download');

  let selectedFile: File | undefined;
  let active: AbortController | undefined;
  let resultUrl: string | undefined;
  let temporaryEntry: string | undefined;
  let downloadRequested = false;
  let sourceUrl: string | undefined;
  let cropUrl: string | undefined;
  let gifUrl: string | undefined;
  const clearGif = () => { if (gifUrl) URL.revokeObjectURL(gifUrl); gifUrl = undefined; gifSource?.removeAttribute('src'); if (gifSource) required('video-gif-source-panel').hidden = true; };

  const setStatus = (message: string, state: 'working' | 'ready' | 'error' | 'idle') => {
    status.textContent = message;
    status.dataset.state = state;
  };
  const releaseResult = () => {
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = undefined;
    // Downloads may still read the OPFS file after the UI changes.
    if (!downloadRequested) void releaseVideoOutput(temporaryEntry);
    temporaryEntry = undefined;
    downloadRequested = false;
    download.removeAttribute('href');
    download.removeAttribute('download');
    download.hidden = true;
    resultPanel.hidden = true;
  };
  const target=document.querySelector<HTMLInputElement>('#target-mb');
  const jobProgressLabel = (value: VideoProgress) => {
    const label = phaseLabel(value, t);
    return value.pass && value.phase === 'convert'
      ? label + (lang === 'ru' ? ' · проход ' : ' · pass ') + value.pass
      : label;
  };
  const invalidateCompression = () => {
    releaseResult();
    if (selectedFile) setStatus(t.converterSelected, 'idle');
  };
  quality?.addEventListener('change',()=>{
    required('target-wrap').hidden=quality.value!=='target';
    invalidateCompression();
  });
  target?.addEventListener('input', invalidateCompression);
  const readLayer = layer && source ? overlayPreview(layer,source,lang==='ru',releaseResult) : null;
  for (const field of [rotateAngle, rotateMirror]) field?.addEventListener('change', () => {
    releaseResult();
    if (selectedFile) setStatus(t.converterSelected, 'idle');
  });
  if (quality || layer || removeAudio || gifVideo || reverse || loopCount || speedFactor || soundFile) format.addEventListener('change', () => {
    releaseResult();
    if (selectedFile) setStatus(t.converterSelected, 'idle');
  });
  if (gifVideo) window.addEventListener('pagehide', event => { if (!event.persisted) clearGif(); });
  for (const field of [speedFactor, speedAudio]) field?.addEventListener('change', () => { releaseResult(); if (selectedFile) setStatus(t.converterSelected, 'idle'); });
  loopCount?.addEventListener('change', () => { releaseResult(); if (selectedFile) setStatus(t.converterSelected, 'idle'); });
  const refreshStart = () => { start.disabled = !selectedFile || Boolean(active) || Boolean(soundFile && !soundFile.files?.[0]); };
  for (const field of [soundFile, soundMode, soundVolume, originalVolume]) field?.addEventListener('change', () => {
    releaseResult(); if (originalVolume) originalVolume.disabled = soundMode?.value !== 'mix';
    if (selectedFile) setStatus(t.converterSelected, 'idle');
    refreshStart();
  });
  const clearSource = () => {
    if (!source) return;
    source.pause();
    source.removeAttribute('src');
    source.load();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = undefined;
    required('video-trim-source-panel').hidden = true;
    if (useStart) useStart.disabled = true;
    if (useEnd) useEnd.disabled = true;
    setText('video-trim-duration', '');
  };
  const refreshSourceButtons = () => {
    const disabled = Boolean(active) || !source || source.readyState < 1;
    if (useStart) useStart.disabled = disabled;
    if (useEnd) useEnd.disabled = disabled;
  };
  source?.addEventListener('loadedmetadata', () => {
    if (rotateAngle || removeAudio || reverse) {
      setText('video-trim-duration', source.videoWidth + ' × ' + source.videoHeight + ' px');
    } else if (resizeWidth && resizeHeight) {
      if (!resizeWidth.value && source.videoWidth >= 2) resizeWidth.value = String(Math.floor(source.videoWidth / 2) * 2);
      if (!resizeHeight.value && source.videoHeight >= 2) resizeHeight.value = String(Math.floor(source.videoHeight / 2) * 2);
      setText('video-trim-duration', source.videoWidth + ' × ' + source.videoHeight + ' px');
    } else if (Number.isFinite(source.duration)) setText('video-trim-duration', (lang === 'ru' ? 'Длительность: ' : 'Duration: ') + source.duration.toFixed(3) + (lang === 'ru' ? ' сек.' : ' sec.'));
    refreshSourceButtons();
  });
  source?.addEventListener('error', () => {
    setText('video-trim-duration', (rotateAngle || removeAudio || reverse) ? (lang === 'ru' ? 'Предпросмотр недоступен.' : 'Preview unavailable.') : lang === 'ru' ? 'Предпросмотр недоступен. Можно задать время вручную.' : 'Preview unavailable. Enter times manually.');
    refreshSourceButtons();
  });
  useStart?.addEventListener('click', () => { if (source && trimStart) trimStart.value = source.currentTime.toFixed(3); });
  useEnd?.addEventListener('click', () => { if (source && trimEnd) trimEnd.value = source.currentTime.toFixed(3); });
  resizePreset?.addEventListener('change', () => {
    if (!resizeWidth || !resizeHeight || resizePreset.value === 'custom') return;
    const [w, h] = resizePreset.value.split('x');
    resizeWidth.value = w; resizeHeight.value = h;
  });
  for (const field of [resizeWidth, resizeHeight]) field?.addEventListener('input', () => { if (resizePreset) resizePreset.value = 'custom'; });

  const readCrop = (): VideoCrop | undefined => {
    const [left, top, width, height] = cropFields.map(field => field?.valueAsNumber ?? NaN);
    if (![left, top, width, height].every(Number.isSafeInteger) || left < 0 || top < 0 || width < 2 || height < 2 || width % 2 || height % 2) return undefined;
    if (cropSource?.videoWidth && (left + width > cropSource.videoWidth || top + height > cropSource.videoHeight)) return undefined;
    return { left, top, width, height };
  };
  const clearCrop = () => {
    if (!cropSource) return;
    cropSource.pause(); cropSource.removeAttribute('src'); cropSource.load();
    if (cropUrl) URL.revokeObjectURL(cropUrl);
    cropUrl = undefined;
    required('video-crop-source-panel').hidden = true;
    if (cropCanvas) cropCanvas.hidden = true;
    setText('video-crop-dimensions', '');
  };
  const drawCrop = () => {
    if (!cropCanvas || !cropSource || cropSource.readyState < 2) return;
    const rect = readCrop();
    if (!rect) { cropCanvas.hidden = true; return; }
    const scale = Math.min(1, 640 / cropSource.videoWidth, 480 / cropSource.videoHeight);
    cropCanvas.width = Math.max(1, Math.round(cropSource.videoWidth * scale));
    cropCanvas.height = Math.max(1, Math.round(cropSource.videoHeight * scale));
    const ctx = cropCanvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(cropSource, 0, 0, cropCanvas.width, cropCanvas.height);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    const x = rect.left * scale, y = rect.top * scale, w = rect.width * scale, h = rect.height * scale;
    ctx.fillRect(0, 0, cropCanvas.width, y);
    ctx.fillRect(0, y + h, cropCanvas.width, cropCanvas.height - y - h);
    ctx.fillRect(0, y, x, h);
    ctx.fillRect(x + w, y, cropCanvas.width - x - w, h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    cropCanvas.hidden = false;
  };
  cropSource?.addEventListener('loadedmetadata', () => {
    const fields = cropFields;
    if (fields[2] && fields[2].value === '') fields[2].value = String(Math.floor(cropSource.videoWidth / 2) * 2);
    if (fields[3] && fields[3].value === '') fields[3].value = String(Math.floor(cropSource.videoHeight / 2) * 2);
    setText('video-crop-dimensions', cropSource.videoWidth + ' × ' + cropSource.videoHeight + ' px');
    drawCrop();
  });
  for (const event of ['loadeddata', 'seeked', 'timeupdate']) cropSource?.addEventListener(event, drawCrop);
  for (const field of cropFields) field?.addEventListener('input', drawCrop);
  cropSource?.addEventListener('error', () => setText('video-crop-dimensions', lang === 'ru' ? 'Предпросмотр недоступен. Введите размеры вручную.' : 'Preview unavailable. Enter dimensions manually.'));

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (active) return;
    selectedFile = file;
    releaseResult();
    if (gifSource) { clearGif(); gifUrl = URL.createObjectURL(file); gifSource.src = gifUrl; required('video-gif-source-panel').hidden = false; }
    if (cropSource) {
      clearCrop();
      cropFields.forEach((field, index) => { if (field) field.value = index < 2 ? '0' : ''; });
      cropUrl = URL.createObjectURL(file);
      cropSource.src = cropUrl;
      required('video-crop-source-panel').hidden = false;
      cropSource.load();
    }
    if (source && ((trimStart && trimEnd) || (resizeWidth && resizeHeight) || rotateAngle || removeAudio || reverse || loopCount || speedFactor || soundFile || layer)) {
      clearSource();
      if (trimStart) trimStart.value = '0';
      if (trimEnd) trimEnd.value = '';
      if (resizeWidth) resizeWidth.value = '';
      if (resizeHeight) resizeHeight.value = '';
      if (resizePreset) resizePreset.value = 'custom';
      sourceUrl = URL.createObjectURL(file);
      source.src = sourceUrl;
      required('video-trim-source-panel').hidden = false;
      source.load();
    }
    setText('video-converter-file-name', file.name);
    setText('video-converter-file-size', formatBytes(file.size, lang));
    details.hidden = false;
    setStatus(t.converterSelected, 'idle');
    refreshStart();
  });

  bindDrop(picker, files => {
    const file = files[0];
    if (!file || input.disabled) return;
    const selection = new DataTransfer();
    selection.items.add(file);
    input.files = selection.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  start.addEventListener('click', async () => {
    const file = selectedFile;
    if (!file || active) {
      if (!file) setStatus(t.converterNoFile, 'error');
      return;
    }

    const targetBytes=quality?.value==='target' && target ? Math.round(target.valueAsNumber*1e6):undefined;
    if(targetBytes!==undefined && (!target?.checkValidity() || !Number.isFinite(targetBytes))){
      setStatus(lang==='ru'?'Укажите размер от 0,01 до 500 МБ.':'Enter 0.01 to 500 MB.', 'error'); return;
    }
    const audio = soundFile?.files?.[0];
    if (soundFile && (!audio || !soundVolume?.checkValidity() || (soundMode?.value === 'mix' && !originalVolume?.checkValidity()) || !Number.isFinite(soundVolume?.valueAsNumber) || (soundMode?.value === 'mix' && !Number.isFinite(originalVolume?.valueAsNumber)))) { setStatus(t.converterSelected, 'error'); return; }
    let transform: VideoTransform | undefined;
    if (rotateAngle && rotateMirror) {
      transform = { rotation: Number(rotateAngle.value) as VideoTransform['rotation'], mirror: rotateMirror.value as VideoTransform['mirror'] };
      if (!isValidVideoTransform(transform) || (transform.rotation === 0 && transform.mirror === 'none')) { setStatus(transformInvalid, 'error'); return; }
    }
    let resize: VideoResize | undefined;
    if (resizeWidth && resizeHeight && resizeFit) {
      resize = { width: resizeWidth.valueAsNumber, height: resizeHeight.valueAsNumber, fit: resizeFit.value as VideoResize['fit'] };
      if (!isValidVideoResize(resize)) { setStatus(resizeInvalid, 'error'); return; }
    }
    const crop = cropSource ? readCrop() : undefined;
    if (cropSource && !crop) { setStatus(cropInvalid, 'error'); return; }
    let trim: VideoTrimRange | undefined;
    if (trimStart && trimEnd) {
      const from = trimStart.valueAsNumber;
      const to = trimEnd.value === '' && !trimEnd.validity.badInput ? undefined : trimEnd.valueAsNumber;
      if (!Number.isFinite(from) || from < 0 || (to !== undefined && (!Number.isFinite(to) || to <= from))) {
        setStatus(trimInvalid, 'error');
        return;
      }
      trim = { start: from, ...(to === undefined ? {} : { end: to }) };
    }
    releaseResult();
    const controller = new AbortController();
    active = controller;
    input.disabled = true;
    format.disabled = true;
    if (loopCount) loopCount.disabled = true;
    if (speedFactor) speedFactor.disabled = true; if (speedAudio) speedAudio.disabled = true;
    for (const field of [soundFile, soundMode, soundVolume, originalVolume]) if (field) field.disabled = true;
    if(target) target.disabled=true;
    if (layer) layer.disabled = true;
    if (quality) quality.disabled = true;
    for (const field of [resizeWidth, resizeHeight, resizeFit, resizePreset, rotateAngle, rotateMirror]) if (field) field.disabled = true;
    if (trimStart) trimStart.disabled = true;
    if (trimEnd) trimEnd.disabled = true;
    source?.pause();
    cropSource?.pause();
    cropFields.forEach(field => { if (field) field.disabled = true; });
    refreshSourceButtons();
    start.disabled = true;
    cancel.hidden = false;
    progress.hidden = false;
    progress.value = 0;
    setStatus(t.converterWorking, 'working');

    try {
      const onProgress = (value: VideoProgress) => { progress.value = value.value === undefined ? progress.value : Math.round(value.value * 100); setStatus(phaseLabel(value, t), 'working'); };
      const result = soundFile && audio && soundMode && soundVolume && originalVolume ? await dispatcher.sound(file, audio, format.value as VideoOutputFormatId, { mode: soundMode.value === 'mix' ? 'mix' : 'replace', volume: soundVolume.valueAsNumber / 100, originalVolume: soundMode.value === 'mix' ? originalVolume.valueAsNumber / 100 : 0 }, controller.signal, onProgress) : speedFactor && speedAudio ? await dispatcher.speed(file, format.value as VideoOutputFormatId, { factor: Number(speedFactor.value), mute: speedAudio.value === 'mute' }, controller.signal, onProgress) : loopCount ? await dispatcher.loop(file, format.value as VideoOutputFormatId, Number(loopCount.value), controller.signal, onProgress) : reverse ? await dispatcher.reverse(file, format.value as VideoOutputFormatId, controller.signal, onProgress) : gifVideo ? await dispatcher.gifToVideo(file, format.value as VideoOutputFormatId, controller.signal, onProgress) : await dispatcher.convert(
        file,
        format.value as VideoOutputFormatId,
        controller.signal,
        value => {
          progress.value = value.value === undefined ? progress.value : Math.round(value.value * 100);
          setStatus(jobProgressLabel(value), 'working');
        },
        targetBytes ? {targetBytes} : readLayer ? { overlay:readLayer() } : removeAudio ? { removeAudio: true } : transform ? { transform } : resize ? { resize } : crop ? { crop } : trim ? { trim } : quality ? { compression: quality.value as VideoCompressionLevel } : undefined,
      );
      if (controller.signal.aborted) {
        void releaseVideoOutput(result.temporaryEntry);
        setStatus(t.converterCancelled, 'idle');
        return;
      }
      temporaryEntry = result.temporaryEntry;
      resultUrl = URL.createObjectURL(result.file);
      preview.src = resultUrl;
      preview.load();
      setText('video-converter-result-name', result.fileName);
      setText('video-converter-result-size', formatBytes(result.size, lang));
      setText('video-converter-result-video-codec', codecLabel(result.videoCodec, lang));
      setText('video-converter-result-audio-codec', codecLabel(result.audioCodec, lang));
      if (quality) {
        setText('video-compression-original', formatBytes(file.size, lang));
        const percentage = (result.size - file.size) / file.size;
        const formatted = new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(percentage);
        const note = result.size < file.size ? (lang === 'ru' ? 'меньше' : 'smaller') : result.size > file.size ? (lang === 'ru' ? 'больше — можно оставить оригинал' : 'larger — consider keeping the original') : (lang === 'ru' ? 'без изменения' : 'unchanged');
        setText('video-compression-difference', formatted + ' · ' + note + (targetBytes ?
          ' · '+(result.size<=targetBytes ? (lang==='ru'?'В пределах цели':'Within target') : (lang==='ru'?'Цель превышена':'Over target'))+' ('+result.size+' / '+targetBytes+' B)' : ''));
      }
      download.href = resultUrl;
      download.download = result.fileName;
      download.hidden = false;
      download.textContent = t.converterDownload + ' (' + formatBytes(result.size, lang) + ')';
      resultPanel.hidden = false;
      progress.value = 100;
      if (targetBytes !== undefined && result.size > targetBytes) {
        setStatus(lang === 'ru'
          ? `Лимит не достигнут. Доступный для скачивания файл больше цели: ${result.size} Б вместо ${targetBytes} Б. Попробуйте увеличить лимит.`
          : `Target not met. The available download exceeds the limit: ${result.size} B instead of ${targetBytes} B. Try increasing the limit.`, 'error');
      } else if (quality && result.size >= file.size) {
        // "ready" means a valid download is available, not that any bytes were saved.
        setStatus(lang === 'ru'
          ? `Размер не уменьшился: ${result.size} Б при исходных ${file.size} Б. Можно оставить оригинал или скачать другой вариант.`
          : `No size reduction: ${result.size} B vs. ${file.size} B originally. Keep the original or download the alternative.`, 'ready');
      } else {
        setStatus(t.converterReady, 'ready');
      }
    } catch (error) {
      releaseResult();
      const invalid = error instanceof VideoError && ['limits','input-invalid','tracks-unavailable'].includes(error.code);
      if (layer && error instanceof VideoError && error.code === 'subtitle-empty') {
        setStatus(lang === 'ru' ? 'Ни одна реплика не попала на кадры видео. Проверьте сдвиг и время субтитров.' : 'No subtitles fall on video frames. Check the offset and cue times.', 'error');
      } else if (layer && error instanceof VideoError && error.code === 'subtitle-density') {
        setStatus(lang === 'ru' ? 'На одном кадре больше шести строк. Уменьшите число пересекающихся реплик.' : 'More than six lines on a frame. Reduce overlapping cues.', 'error');
      } else if (invalid && layer) {
        setStatus(lang==='ru'?'Проверьте наложение и тайминг. Нужен SDR до 10 минут, чётные стороны от 64 пикселей, до 2 073 600 пикселей, одна видеодорожка и не более одной аудиодорожки.':'Check overlay and timing. Use SDR up to 10 minutes, even dimensions ≥64 px, up to 2,073,600 pixels, one video and at most one audio track.', 'error');
      } else if (error instanceof VideoError && error.code === 'limits' && targetBytes) {
        setStatus(lang==='ru'?'Цель вне диапазона для этой длительности. Увеличьте слишком маленькую цель или уменьшите большую. Видеобитрейт: от 64 кбит/с до 80 Мбит/с.':'Target outside the range for this duration. Increase a small target or reduce a large one. Video bitrate: 64 kbps to 80 Mbps.', 'error');
      } else if (invalid && targetBytes) {
        setStatus(lang==='ru'?'Проверьте файл и цель: SDR, одна видеодорожка, до одной аудиодорожки. Расчётный видеобитрейт должен быть от 64 кбит/с до 80 Мбит/с.':'Check source and target: SDR, one video and up to one audio track. Estimated video bitrate must be 64 kbps to 80 Mbps.', 'error');
      } else setStatus(error instanceof VideoError && error.code === 'transform-invalid' ? transformInvalid : error instanceof VideoError && error.code === 'resize-range' ? resizeInvalid : error instanceof VideoError && error.code === 'crop-range' ? cropInvalid : error instanceof VideoError && error.code === 'trim-range' ? trimInvalid : errorMessage(error, t), error instanceof VideoError && error.code === 'cancelled' ? 'idle' : 'error');
    } finally {
      if (active === controller) active = undefined;
      input.disabled = false;
      format.disabled = false;
      if (loopCount) loopCount.disabled = false;
      if (speedFactor) speedFactor.disabled = false; if (speedAudio) speedAudio.disabled = false;
      for (const field of [soundFile, soundMode, soundVolume]) if (field) field.disabled = false;
      if (originalVolume) originalVolume.disabled = soundMode?.value !== 'mix';
      if(target) target.disabled=false;
      if (layer) layer.disabled = false;
      if (quality) quality.disabled = false;
      for (const field of [resizeWidth, resizeHeight, resizeFit, resizePreset, rotateAngle, rotateMirror]) if (field) field.disabled = false;
      if (trimStart) trimStart.disabled = false;
      if (trimEnd) trimEnd.disabled = false;
      cropFields.forEach(field => { if (field) field.disabled = false; });
      refreshSourceButtons();
      cancel.hidden = true;
      progress.hidden = true;
      refreshStart();
    }
  });

  download.addEventListener('click', () => { if (resultUrl) downloadRequested = true; });
  cancel.addEventListener('click', () => active?.abort());
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    active?.abort();
    dispatcher.dispose();
    clearSource();
    clearCrop();
    releaseResult();
  }, { once: true });
}

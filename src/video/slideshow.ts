import { bindDrop, required } from '../ui/dom.ts';
import { VideoDispatcher, VideoError } from './dispatcher.ts';
import type { SlideshowOptions, VideoOutputFormatId } from './contracts.ts';
import { checkSlideshowFiles, isValidSlideshowOptions, slideshowLimits } from './slideshow-options.ts';

export function bindSlideshow(lang: 'ru' | 'en') {
  const input = document.getElementById('video-slideshow-file') as HTMLInputElement | null;
  if (!input) return;
  const ru = lang === 'ru';
  const merge = input.dataset.merge === 'true';
  const maxFiles = merge ? 10 : slideshowLimits.maxFiles, maxFileBytes = merge ? 32 * 1024 ** 2 : slideshowLimits.maxFileBytes;
  const list = required<HTMLOListElement>('video-slideshow-list');
  const panel = required('video-slideshow-photos');
  const seconds = required<HTMLInputElement>('video-slideshow-seconds');
  const size = required<HTMLSelectElement>('video-slideshow-size');
  const fit = required<HTMLSelectElement>('video-slideshow-fit');
  const format = required<HTMLSelectElement>('video-slideshow-format');
  const start = required<HTMLButtonElement>('video-slideshow-start');
  const cancel = required<HTMLButtonElement>('video-slideshow-cancel');
  const status = required('video-slideshow-status');
  const duration = required('video-slideshow-duration');
  const progress = required<HTMLProgressElement>('video-slideshow-progress');
  const resultPanel = required('video-slideshow-result');
  const preview = required<HTMLVideoElement>('video-slideshow-preview');
  const download = required<HTMLAnchorElement>('video-slideshow-download');
  const dispatcher = new VideoDispatcher();
  const photos: { file: File; url: string }[] = [];
  let active: AbortController | undefined, resultUrl: string | undefined;
  const setStatus = (message: string, state: 'idle' | 'working' | 'error' | 'ready') => { status.textContent = message; status.dataset.state = state; };
  const release = () => { preview.pause(); preview.removeAttribute('src'); preview.load(); if (resultUrl) URL.revokeObjectURL(resultUrl); resultUrl = undefined; download.removeAttribute('href'); download.removeAttribute('download'); resultPanel.hidden = true; };
  const options = (): SlideshowOptions => { const [width, height] = size.value.split('x').map(Number); return { secondsPerPhoto: merge ? 1 : seconds.valueAsNumber, width, height, fit: fit.value as SlideshowOptions['fit'] }; };
  const refresh = () => {
    const opts = options(); const total = photos.length * opts.secondsPerPhoto;
    duration.textContent = merge ? (ru ? 'Клипов: ' : 'Clips: ') + photos.length : Number.isFinite(total) ? (ru ? 'Длительность: ' : 'Duration: ') + total + (ru ? ' сек.' : ' sec.') : '';
    start.disabled = Boolean(active) || (merge ? photos.length < 2 || photos.length > maxFiles : !checkSlideshowFiles(photos.map(item => item.file)) || total > slideshowLimits.maxSeconds) || !isValidSlideshowOptions(opts);
    input.disabled = seconds.disabled = size.disabled = fit.disabled = format.disabled = Boolean(active);
    cancel.hidden = !active;
    list.querySelectorAll<HTMLButtonElement>('button').forEach(button => { button.disabled = Boolean(active) || button.dataset.boundary === 'true'; });
  };
  const invalidate = () => { release(); setStatus('', 'idle'); refresh(); };
  const render = () => {
    list.replaceChildren(); panel.hidden = !photos.length;
    photos.forEach((photo, index) => {
      const li = document.createElement('li');
      const img = merge ? document.createElement('video') : document.createElement('img'); img.src = photo.url;
      if (img instanceof HTMLVideoElement) { img.preload = 'metadata'; img.muted = true; img.playsInline = true; img.setAttribute('aria-hidden', 'true'); } else { img.alt = ''; img.loading = 'lazy'; }
      const name = document.createElement('span'); name.textContent = (index + 1) + '. ' + photo.file.name;
      const actions = document.createElement('div'); actions.className = 'video-slide-actions';
      for (const [action, label, glyph] of [['up', ru ? 'Переместить вверх' : 'Move up', '↑'], ['down', ru ? 'Переместить вниз' : 'Move down', '↓'], ['remove', ru ? 'Удалить' : 'Remove', '×']]) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn--secondary'; button.dataset.action = action; button.textContent = glyph;
        button.setAttribute('aria-label', label + ': ' + photo.file.name); button.dataset.boundary = String(action === 'up' && index === 0 || action === 'down' && index === photos.length - 1);
        button.addEventListener('click', () => {
          if (active) return;
          if (action === 'remove') { URL.revokeObjectURL(photo.url); photos.splice(index, 1); }
          else { const to = index + (action === 'up' ? -1 : 1); if (to < 0 || to >= photos.length) return; [photos[index], photos[to]] = [photos[to], photos[index]]; }
          invalidate(); render();
        });
        actions.append(button);
      }
      li.append(img, name, actions); list.append(li);
    });
    refresh();
  };
  const add = (files: File[]) => {
    if (active || !files.length) return;
    const all = [...photos.map(item => item.file), ...files];
    if (all.length > maxFiles || all.some(file => !file.size || file.size > maxFileBytes || !(merge ? /\.(mp4|m4v|mov|mkv|webm|ts)$/i : /\.(jpe?g|png|webp)$/i).test(file.name)) || all.reduce((n, file) => n + file.size, 0) > slideshowLimits.maxTotalBytes) {
      setStatus(merge ? (ru ? 'Выберите до 10 видео, до 32 МиБ каждое и 100 МиБ суммарно.' : 'Choose up to 10 videos, up to 32 MiB each and 100 MiB total.') : ru ? 'Выберите до 20 JPEG, PNG или WebP, до 20 МиБ каждый и 100 МиБ суммарно.' : 'Choose up to 20 JPEG, PNG or WebP files, up to 20 MiB each and 100 MiB total.', 'error'); return;
    }
    for (const file of files) photos.push({ file, url: URL.createObjectURL(file) });
    invalidate(); render();
  };
  input.addEventListener('change', () => { add(Array.from(input.files ?? [])); input.value = ''; });
  bindDrop(required('video-slideshow-picker'), files => add(Array.from(files)));
  for (const field of [seconds, size, fit, format]) field.addEventListener('input', invalidate);
  start.addEventListener('click', async () => {
    if (active || start.disabled) return;
    release(); const controller = new AbortController(); active = controller; refresh(); progress.hidden = false; progress.value = 0;
    setStatus(ru ? 'Создаём видео…' : 'Creating video…', 'working');
    try {
      const onProgress = (value: import('./contracts.ts').VideoProgress) => {
        if (value.value !== undefined) { progress.value = Math.round(value.value * 100); setStatus((ru ? 'Обработка: ' : 'Processing: ') + progress.value + '%', 'working'); }
      };
      const files = photos.map(item => item.file), opts = options();
      const result = merge ? await dispatcher.merge(files, format.value as VideoOutputFormatId, { width: opts.width, height: opts.height, fit: opts.fit }, controller.signal, onProgress) : await dispatcher.slideshow(files, format.value as VideoOutputFormatId, opts, controller.signal, onProgress);
      if (controller.signal.aborted) { setStatus(ru ? 'Отменено.' : 'Cancelled.', 'idle'); return; }
      resultUrl = URL.createObjectURL(result.file); preview.src = resultUrl; preview.load(); download.href = resultUrl; download.download = result.fileName;
      required('video-slideshow-details').textContent = (result.size / 1024 ** 2).toFixed(2) + (ru ? ' МиБ' : ' MiB');
      resultPanel.hidden = false; setStatus(ru ? 'Видео готово.' : 'Video ready.', 'ready');
    } catch (error) {
      const code = error instanceof VideoError ? error.code : '';
      const messages: Record<string, string> = { 'cancelled': ru ? 'Отменено.' : 'Cancelled.', 'input-invalid': merge ? (ru ? 'Не удалось прочитать один из клипов.' : 'Could not read one of the clips.') : ru ? 'Не удалось прочитать одну из фотографий.' : 'Could not read one of the photos.', 'tracks-unavailable': ru ? 'Поддерживаются одна видеодорожка и до одной моно- или стереодорожки в каждом клипе.' : 'Each clip must have one video track and at most one mono or stereo audio track.', 'limits': ru ? 'Превышен лимит размера, разрешения или длительности.' : 'Size, resolution or duration limit exceeded.', 'codec-unavailable': ru ? 'Браузер не поддерживает выбранный видеокодек. Попробуйте другой формат.' : 'The browser cannot encode this format. Try another format.', 'output-limit': ru ? 'Результат больше 64 МиБ. Уменьшите разрешение или длительность.' : 'Output exceeds 64 MiB. Reduce resolution or duration.' };
      setStatus(messages[code] ?? (ru ? 'Не удалось создать видео.' : 'Could not create the video.'), code === 'cancelled' ? 'idle' : 'error');
    } finally { active = undefined; progress.hidden = true; refresh(); }
  });
  cancel.addEventListener('click', () => active?.abort());
  window.addEventListener('pagehide', event => { if (!event.persisted) { active?.abort(); dispatcher.dispose(); release(); for (const photo of photos) URL.revokeObjectURL(photo.url); photos.length = 0; } });
  refresh();
}

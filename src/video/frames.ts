import { bindDrop, required } from '../ui/dom.ts';
import { VideoDispatcher, VideoError } from './dispatcher.ts';
import type { FrameFormat } from './contracts.ts';

export function bindVideoFrames(lang: 'ru' | 'en') {
  const input = document.getElementById('video-frame-file') as HTMLInputElement | null;
  if (!input) return;
  const ru = lang === 'ru';
  const source = required<HTMLVideoElement>('video-frame-source');
  const sourcePanel = required('video-frame-source-panel');
  const current = required<HTMLButtonElement>('video-frame-current');
  const time = required<HTMLInputElement>('video-frame-time');
  const format = required<HTMLSelectElement>('video-frame-format');
  const gifDuration = document.getElementById('video-gif-duration') as HTMLInputElement | null;
  const gifFps = document.getElementById('video-gif-fps') as HTMLSelectElement | null;
  const gif = Boolean(gifDuration && gifFps);
  const start = required<HTMLButtonElement>('video-frame-start');
  const cancel = required<HTMLButtonElement>('video-frame-cancel');
  const status = required('video-frame-status');
  const result = required('video-frame-result');
  const image = required<HTMLImageElement>('video-frame-image');
  const download = required<HTMLAnchorElement>('video-frame-download');
  const dispatcher = new VideoDispatcher();
  let selected: File | undefined, sourceUrl: string | undefined, resultUrl: string | undefined, active: AbortController | undefined;
  const setStatus = (message: string, state: 'idle' | 'working' | 'ready' | 'error') => { status.textContent = message; status.dataset.state = state; };
  const clearResult = () => {
    image.removeAttribute('src'); download.removeAttribute('href'); download.removeAttribute('download');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = undefined; result.hidden = true;
  };
  const clearSource = () => {
    source.pause(); source.removeAttribute('src'); source.load();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = undefined; sourcePanel.hidden = true;
    required('video-frame-duration').textContent = ''; current.disabled = true;
  };
  const ready = () => { start.disabled = !selected || Boolean(active); current.disabled = Boolean(active) || source.readyState < 1; };
  const invalidate = () => {
    clearResult();
    if (selected) setStatus(ru ? 'Выберите момент и формат изображения.' : 'Choose a time and image format.', 'idle');
  };
  source.addEventListener('loadedmetadata', () => {
    required('video-frame-duration').textContent = Number.isFinite(source.duration) ? source.duration.toFixed(3) + (ru ? ' сек.' : ' sec.') : '';
    ready();
  });
  source.addEventListener('error', () => {
    required('video-frame-duration').textContent = ru ? 'Предпросмотр недоступен. Введите время вручную.' : 'Preview unavailable. Enter a time manually.';
    ready();
  });
  current.addEventListener('click', () => { time.value = source.currentTime.toFixed(3); invalidate(); });
  time.addEventListener('input', invalidate); format.addEventListener('change', invalidate);
  gifDuration?.addEventListener('input', invalidate); gifFps?.addEventListener('change', invalidate);
  input.addEventListener('change', () => {
    if (active) return;
    selected = input.files?.[0];
    clearSource(); clearResult();
    required('video-frame-file-name').textContent = selected?.name ?? '';
    if (selected) {
      time.value = '0'; if (gifDuration) gifDuration.value = ''; sourceUrl = URL.createObjectURL(selected); source.src = sourceUrl; sourcePanel.hidden = false; source.load(); invalidate();
    } else setStatus('', 'idle');
    ready();
  });
  bindDrop(required('video-frame-picker'), files => {
    if (input.disabled || !files[0]) return;
    const transfer = new DataTransfer(); transfer.items.add(files[0]); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  start.addEventListener('click', async () => {
    if (!selected || active) return;
    const seconds = time.valueAsNumber;
    const rangeError = ru ? 'Укажите время внутри видео.' : 'Enter a time within the video.';
    clearResult();
    if (!Number.isFinite(seconds) || seconds < 0) { setStatus(rangeError, 'error'); return; }
    const duration = gifDuration?.value === '' ? undefined : gifDuration?.valueAsNumber;
    if (gif && (gifDuration?.validity.badInput || (duration !== undefined && (!Number.isFinite(duration) || duration < 0.1 || duration > 10)))) {
      setStatus(ru ? 'Укажите длительность от 0,1 до 10 секунд.' : 'Enter a duration between 0.1 and 10 seconds.', 'error'); return;
    }
    const controller = new AbortController(); active = controller;
    input.disabled = time.disabled = format.disabled = true; source.pause(); ready(); cancel.hidden = false;
    if (gifDuration) gifDuration.disabled = true; if (gifFps) gifFps.disabled = true;
    setStatus(gif ? (ru ? 'Создаём GIF…' : 'Creating GIF…') : ru ? 'Извлекаем кадр…' : 'Extracting frame…', 'working');
    try {
      const frame = gif && gifFps ? await dispatcher.createGif(selected, { time: seconds, duration, fps: Number(gifFps.value), maxSide: Number(format.value) }, controller.signal, progress => {
        if (progress.value !== undefined) setStatus((ru ? 'Создаём GIF: ' : 'Creating GIF: ') + Math.round(progress.value * 100) + '%', 'working');
      }) : await dispatcher.extractFrame(selected, { time: seconds, format: format.value as FrameFormat }, controller.signal);
      if (controller.signal.aborted) return;
      resultUrl = URL.createObjectURL(frame.file); image.src = resultUrl; download.href = resultUrl; download.download = frame.file.name;
      required('video-frame-details').textContent = frame.width + ' × ' + frame.height + ' px · ' + ('timestamp' in frame ? frame.timestamp : frame.duration).toFixed(3) + (ru ? ' сек.' : ' sec.');
      result.hidden = false; setStatus(gif ? (ru ? 'GIF готов.' : 'GIF ready.') : ru ? 'Кадр готов.' : 'Frame ready.', 'ready');
    } catch (error) {
      const code = error instanceof VideoError ? error.code : '';
      const messages: Record<string, string> = {
        'gif-range': ru ? 'Проверьте начало и длительность фрагмента (до 10 секунд).' : 'Check the clip start and duration (up to 10 seconds).',
        'frame-range': rangeError, 'cancelled': ru ? 'Отменено.' : 'Cancelled.',
        'codec-unavailable': ru ? 'Браузер не поддерживает видеокодек.' : 'The browser cannot decode this video codec.',
        'output-limit': ru ? 'Выберите видео до 4096 пикселей по каждой стороне и не более 8 847 360 пикселей на кадр.' : 'Choose a video up to 4,096 pixels on each side and 8,847,360 pixels per frame.',
        'limits': ru ? 'Файл превышает лимит 8 ГиБ.' : 'File exceeds the 8 GiB limit.',
        'timeout': ru ? 'Обработка заняла слишком много времени.' : 'Processing timed out.',
      };
      setStatus(messages[code] ?? (ru ? 'Не удалось извлечь кадр. Проверьте файл или попробуйте другой браузер.' : 'Could not extract frame. Check the file or try another browser.'), code === 'cancelled' ? 'idle' : 'error');
    } finally {
      active = undefined; input.disabled = time.disabled = format.disabled = false; if (gifDuration) gifDuration.disabled = false; if (gifFps) gifFps.disabled = false; cancel.hidden = true; ready();
    }
  });
  cancel.addEventListener('click', () => active?.abort());
  window.addEventListener('pagehide', event => { if (!event.persisted) { active?.abort(); dispatcher.dispose(); clearSource(); clearResult(); } });
}

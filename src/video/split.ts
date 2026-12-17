import { bindDrop, required } from '../ui/dom.ts';
import { VideoDispatcher, VideoError } from './dispatcher.ts';
import { releaseVideoOutput } from './output-storage.ts';
import type { SplitOptions, VideoOutputFormatId } from './contracts.ts';

export function bindVideoSplit(lang: 'ru' | 'en') {
  const input = document.getElementById('video-split-file') as HTMLInputElement | null;
  if (!input) return;
  const ru = lang === 'ru', dispatcher = new VideoDispatcher();
  const source = required<HTMLVideoElement>('video-split-source'), mode = required<HTMLSelectElement>('video-split-mode');
  const count = required<HTMLInputElement>('video-split-count'), interval = required<HTMLInputElement>('video-split-interval'), marks = required<HTMLInputElement>('video-split-marks');
  const current = required<HTMLButtonElement>('video-split-current'), format = required<HTMLSelectElement>('video-split-format');
  const start = required<HTMLButtonElement>('video-split-start'), cancel = required<HTMLButtonElement>('video-split-cancel');
  const status = required('video-split-status'), result = required('video-split-result'), list = required('video-split-list'), progress = required<HTMLProgressElement>('video-split-progress');
  let file: File | undefined, sourceUrl: string | undefined, active: AbortController | undefined;
  const outputs: { url: string; entry?: string; downloaded: boolean }[] = [];
  const setStatus = (message: string, state: 'idle' | 'working' | 'ready' | 'error') => { status.textContent = message; status.dataset.state = state; };
  const release = () => {
    list.querySelectorAll('video').forEach(video => { video.pause(); video.removeAttribute('src'); video.load(); });
    list.replaceChildren(); result.hidden = true;
    for (const item of outputs.splice(0)) { URL.revokeObjectURL(item.url); if (!item.downloaded) void releaseVideoOutput(item.entry); }
  };
  const refresh = () => {
    for (const name of ['count', 'interval', 'marks']) required('video-split-' + name + '-fields').hidden = mode.value !== name;
    for (const field of [input, mode, count, interval, marks, format]) field.disabled = Boolean(active);
    current.disabled = Boolean(active) || source.readyState < 1;
    start.disabled = !file || Boolean(active); cancel.hidden = !active;
  };
  const invalidate = () => { release(); setStatus('', 'idle'); refresh(); };
  const select = (next: File) => {
    if (active) return;
    invalidate(); source.pause(); source.removeAttribute('src'); source.load();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl); sourceUrl = undefined; file = undefined;
    required('video-split-source-panel').hidden = true; required('video-split-duration').textContent = '';
    if (!next.size || next.size > 32 * 1024 ** 2) { setStatus(ru ? 'Выберите видео до 32 МиБ.' : 'Choose a video up to 32 MiB.', 'error'); refresh(); return; }
    file = next; sourceUrl = URL.createObjectURL(next); source.src = sourceUrl; source.load(); required('video-split-source-panel').hidden = false; refresh();
  };
  input.addEventListener('change', () => { const next = input.files?.[0]; if (next) select(next); input.value = ''; });
  bindDrop(required('video-split-picker'), files => { if (files[0]) select(files[0]); });
  source.addEventListener('loadedmetadata', () => { required('video-split-duration').textContent = Number.isFinite(source.duration) ? source.duration.toFixed(3) + (ru ? ' сек.' : ' sec.') : ''; refresh(); });
  source.addEventListener('error', () => { required('video-split-duration').textContent = ru ? 'Предпросмотр недоступен. Можно задать отметки вручную.' : 'Preview unavailable. Enter timestamps manually.'; refresh(); });
  for (const field of [mode, count, interval, marks, format]) field.addEventListener('input', invalidate);
  current.addEventListener('click', () => { if (source.readyState < 1 || active) return; marks.value = [marks.value.trim(), source.currentTime.toFixed(3)].filter(Boolean).join('; '); invalidate(); });
  const readOptions = (): SplitOptions => {
    if (mode.value === 'count') return { mode: 'count', count: count.valueAsNumber };
    if (mode.value === 'interval') return { mode: 'interval', seconds: interval.valueAsNumber };
    return { mode: 'marks', marks: marks.value.split(';').map(value => value.trim()).map(value => value && /^\d+(?:[.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : NaN) };
  };
  start.addEventListener('click', async () => {
    if (!file || active) return;
    release(); source.pause(); const controller = new AbortController(); active = controller; refresh(); progress.hidden = false; progress.value = 0;
    setStatus(ru ? 'Разделяем видео…' : 'Splitting video…', 'working');
    try {
      const parts = await dispatcher.split(file, format.value as VideoOutputFormatId, readOptions(), controller.signal, value => { if (value.value !== undefined) { progress.value = Math.max(progress.value, Math.round(value.value * 100)); setStatus((ru ? 'Обработка: ' : 'Processing: ') + progress.value + '%', 'working'); } });
      if (controller.signal.aborted) { for (const part of parts) void releaseVideoOutput(part.result.temporaryEntry); return; }
      for (const [i, part] of parts.entries()) {
        const url = URL.createObjectURL(part.result.file), entry = { url, entry: part.result.temporaryEntry, downloaded: false }; outputs.push(entry);
        const li = document.createElement('li'), heading = document.createElement('strong');
        heading.textContent = (ru ? 'Часть ' : 'Part ') + (i + 1) + ' · ' + part.start.toFixed(2) + '–' + part.end.toFixed(2) + (ru ? ' сек.' : ' sec.');
        const video = document.createElement('video'); video.src = url; video.controls = true; video.playsInline = true; video.preload = 'metadata';
        const download = document.createElement('a'); download.className = 'btn btn--primary'; download.href = url; download.download = part.result.fileName; download.textContent = (ru ? 'Скачать часть ' : 'Download part ') + (i + 1) + ' · ' + (part.result.size / 1024 ** 2).toFixed(2) + (ru ? ' МиБ' : ' MiB');
        download.addEventListener('click', () => { entry.downloaded = true; }); li.append(heading, video, download); list.append(li);
      }
      result.hidden = false; setStatus(ru ? 'Все части готовы.' : 'All parts are ready.', 'ready');
    } catch (error) {
      release(); const code = error instanceof VideoError ? error.code : '';
      const messages: Record<string, string> = { 'trim-range': ru ? 'Проверьте границы: от 2 до 10 частей, не короче 0,25 секунды, отметки по возрастанию.' : 'Check boundaries: 2–10 parts, at least 0.25 seconds each, ascending timestamps.', 'limits': ru ? 'Превышен лимит размера или 120 секунд.' : 'File size or 120-second limit exceeded.', 'output-limit': ru ? 'Суммарный результат превышает 64 МиБ.' : 'Total output exceeds 64 MiB.', 'cancelled': ru ? 'Отменено.' : 'Cancelled.', 'codec-unavailable': ru ? 'Кодек недоступен. Попробуйте другой формат.' : 'Codec unavailable. Try another format.' };
      setStatus(messages[code] ?? (ru ? 'Не удалось разделить видео.' : 'Could not split video.'), code === 'cancelled' ? 'idle' : 'error');
    } finally { active = undefined; progress.hidden = true; refresh(); }
  });
  cancel.addEventListener('click', () => active?.abort());
  window.addEventListener('pagehide', event => { if (!event.persisted) { active?.abort(); dispatcher.dispose(); release(); if (sourceUrl) URL.revokeObjectURL(sourceUrl); } });
  refresh();
}

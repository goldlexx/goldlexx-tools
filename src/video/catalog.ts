import type { Lang } from '../i18n.ts';
import { bindCatalogFilters, catalogIntro, catalogSections, catalogTabs, escapeCatalogText as esc, faqBody, type CatalogIds, type CatalogItem } from '../ui/catalog-components.ts';
import { icon } from '../ui/icons.ts';
import { renderHeader, renderFooter, workspaceHeading } from '../ui/shell.ts';
import { videoToolCopy, videoTools, videoToolPath, type VideoRoute } from './registry.ts';
import { audioTools, audioToolPath } from '../audio/registry.ts';
import { directionOrigin } from '../directions.ts';

const copy = {
  ru: {
    title: 'Видеоинструменты в браузере',
    description: 'Бесплатные инструменты для видео: проверка параметров, конвертация и сжатие. Файлы обрабатываются на вашем устройстве.',
    heading: 'Инструменты для видео',
    intro: 'Проверяйте параметры, конвертируйте и сжимайте видео прямо в браузере. Без регистрации, загрузки файлов на сервер и водяных знаков.',
    inspectorTitle: 'Информация о видео',
    inspectorDescription: 'Узнайте контейнер, кодеки, разрешение, длительность, частоту кадров и аудиодорожки.',
    converterTitle: 'Конвертер видео',
    converterDescription: 'Конвертируйте MOV, MKV, WebM и другие поддерживаемые видео в MP4 (H.264/AAC) или WebM (VP9/Opus) прямо в браузере.',
    converterFileLabel: 'Выберите видеофайл для конвертации',
    converterFileHint: 'MP4, MOV, MKV, WebM, TS · до 8 ГиБ · файл остаётся на вашем устройстве',
    converterOutputLabel: 'Формат результата',
    converterOutputHint: 'Доступность MP4 и WebM зависит от кодеков браузера и исходного файла. Если один формат недоступен, попробуйте другой.',
    converterStart: 'Конвертировать видео',
    converterCancel: 'Отменить конвертацию',
    converterNoFile: 'Сначала выберите видеофайл.',
    converterSelected: 'Файл выбран. Выберите формат и запустите конвертацию.',
    converterWorking: 'Подготавливаем конвертацию…',
    converterProgress: (n: number) => 'Конвертация: ' + n + '%',
    converterFinalizing: 'Сохраняем результат…',
    converterReady: 'Готово. Скачайте результат на устройство.',
    converterCancelled: 'Конвертация отменена.',
    converterInvalid: 'Не удалось прочитать видео. Проверьте формат и целостность файла.',
    converterCodec: 'Браузер не может декодировать исходную дорожку или создать нужный кодек для выбранного формата.',
    converterTracks: 'Выбранный формат не может сохранить все дорожки. Попробуйте другой формат.',
    converterStorage: 'Для этого файла нужно потоковое временное хранилище OPFS. В текущем браузере оно недоступно; попробуйте файл до 64 МиБ или другой браузер.',
    converterQuota: 'Недостаточно свободного места в браузерном хранилище. Освободите место и повторите попытку.',
    converterOutputLimit: 'Результат превысил безопасный лимит размера.',
    converterTimeout: 'Конвертация заняла слишком много времени. Попробуйте файл меньшего размера.',
    converterWorker: 'Видеодвижок завершился с ошибкой. Обновите страницу и повторите попытку.',
    converterFailed: 'Не удалось завершить конвертацию. Попробуйте другой формат или файл.',
    converterResult: 'Результат',
    converterResultHint: 'Воспроизведение зависит от кодека и возможностей браузера.',
    converterDownload: 'Скачать результат',
    fileLabel: 'Выберите видеофайл',
    fileHint: 'MP4, MOV, MKV, WebM, TS · до 8 ГиБ · содержимое проверяется независимо от расширения',
    choose: 'Выбрать видео',
    skip: 'Перейти к инструментам',
    privacy: 'Видео обрабатывается локально в браузере. Файл не отправляется на сервер.',
    back: 'Все видеоинструменты',
    faqTitle: 'Частые вопросы',
    missing: 'Страница не найдена',
    noFile: 'Сначала выберите видеофайл.',
    loading: 'Загружаем видеодвижок…',
    probe: 'Проверяем контейнер и дорожки…',
    duration: 'Определяем длительность…',
    capabilities: 'Проверяем возможности кодеков…',
    ready: 'Видео проверено. Файл остался на вашем устройстве.',
    cancelled: 'Проверка отменена.',
    invalid: 'Не удалось прочитать видео. Проверьте формат и целостность файла.',
    unsupported: 'Не удалось определить поддерживаемый видеоконтейнер или дорожку.',
    engine: 'Не удалось загрузить видеодвижок. Обновите страницу и повторите попытку.',
    limits: 'Файл пустой или превышает текущий лимит 8 ГиБ.',
    timeout: 'Проверка заняла слишком много времени. Попробуйте файл меньшего размера.',
    worker: 'Видеодвижок завершился с ошибкой. Обновите страницу и повторите попытку.',
    details: 'Параметры файла',
    fileName: 'Имя файла',
    fileSize: 'Размер',
    container: 'Контейнер',
    mime: 'MIME-тип',
    durationLabel: 'Длительность',
    resolution: 'Разрешение',
    frameRate: 'Частота кадров (оценка)',
    rotation: 'Поворот',
    videoCodec: 'Видеокодек',
    videoDecode: 'Декодирование видео',
    bitrate: 'Средний битрейт',
    tracks: 'Дорожки',
    trackCount: (n: number) => 'Всего дорожек: ' + n,
    videoTrack: 'Видео',
    audioTrack: 'Аудио',
    otherTrack: 'Другая',
    supported: 'Поддерживается',
    unsupportedDecode: 'Браузер не декодирует эту дорожку',
    unknown: 'Не определено',
    noTracks: 'Дорожки не найдены.',
    truncated: 'Показаны первые дорожки; полный список слишком велик.',
    preview: 'Предпросмотр',
    previewHint: 'Воспроизведение зависит от кодека и возможностей браузера.',
    encodeVideo: 'Кодеки, которые браузер может кодировать',
    encodeAudio: 'Аудиокодеки, которые браузер может кодировать',
    noCodecs: 'Подходящие кодеки не обнаружены.',
    capabilityHint: 'Видеокодеки проверяются при текущем разрешении и FPS; аудиокодеки — при 48 кГц и двух каналах. Это не гарантия совместимости с каждым контейнером.',
    cancel: 'Отменить проверку',
    faq: [
      ['Какие форматы поддерживаются?', 'Проверяются MP4, MOV, MKV, WebM и MPEG-TS. Возможность чтения зависит также от структуры контейнера и кодеков внутри файла.'],
      ['Видео загружается на сервер?', 'Нет. Браузер считывает параметры видео на вашем устройстве, не отправляя файл на сервер.'],
      ['Почему файл можно проверить, но нельзя воспроизвести?', 'Чтение метаданных контейнера и декодирование видеокодека — разные операции. Браузер может прочитать сведения о файле, но не поддерживать его кодек.'],
      ['Почему список кодеков различается?', 'Список зависит от браузера, устройства, разрешения и частоты кадров. Проверка показывает, какие кодеки доступны при текущих параметрах, но не гарантирует совместимость с каждым контейнером.'],
    ],
    converterFaq: [
      ['Какие выходные форматы доступны?', 'MP4 создаётся с H.264/AAC, WebM — с VP9/Opus, если нужные кодеки доступны. Для WebM могут использоваться VP8/Vorbis, когда исходные дорожки совместимы.'],
      ['Файл отправляется на сервер?', 'Нет. Браузер обрабатывает видео на вашем устройстве и может записать временную копию в локальное хранилище (OPFS). После скачивания копия может остаться. При следующей конвертации браузер попытается удалить копии старше 24 часов. Чтобы удалить их вручную, очистите данные сайта.'],
      ['Почему конвертация недоступна?', 'Нужный кодек может отсутствовать в браузере или устройство не поддерживает декодирование исходной дорожки. В этом случае конвертер не запускает обработку.'],
      ['Почему результат может быть большим?', 'Конвертер меняет контейнер и при необходимости кодирует дорожки в выбранный профиль. Для уменьшения размера нужен отдельный инструмент сжатия.'],
    ],
  },
  en: {
    title: 'Video tools in your browser',
    description: 'Free tools to inspect, convert and compress video files. Files are processed on your device.',
    heading: 'Video tools',
    intro: 'Inspect, convert and compress video files right in your browser. No sign-up, server uploads or watermarks.',
    inspectorTitle: 'Video inspector',
    inspectorDescription: 'Inspect the container, codecs, resolution, duration, frame rate and audio tracks.',
    converterTitle: 'Video converter',
    converterDescription: 'Convert MOV, MKV, WebM and other supported video files to MP4 (H.264/AAC) or WebM (VP9/Opus) in your browser.',
    converterFileLabel: 'Choose a video file to convert',
    converterFileHint: 'MP4, MOV, MKV, WebM, TS · up to 8 GiB · the file stays on your device',
    converterOutputLabel: 'Output format',
    converterOutputHint: 'MP4 and WebM support depends on your browser and the source file. If one format is unavailable, try the other.',
    converterStart: 'Convert video',
    converterCancel: 'Cancel conversion',
    converterNoFile: 'Choose a video file first.',
    converterSelected: 'File selected. Choose a format and start the conversion.',
    converterWorking: 'Preparing conversion…',
    converterProgress: (n: number) => 'Converting: ' + n + '%',
    converterFinalizing: 'Saving the result…',
    converterReady: 'Done. Download the result to your device.',
    converterCancelled: 'Conversion cancelled.',
    converterInvalid: 'Could not read this video. Check its format and file integrity.',
    converterCodec: 'This browser cannot decode a source track or create the codec required by the selected format.',
    converterTracks: 'The selected format cannot preserve every track. Try another format.',
    converterStorage: 'This file requires OPFS streaming storage, which is unavailable in this browser. Try a file up to 64 MiB or another browser.',
    converterQuota: 'There is not enough free browser storage. Free up space and try again.',
    converterOutputLimit: 'The result exceeded the safe output size limit.',
    converterTimeout: 'Conversion took too long. Try a smaller file.',
    converterWorker: 'The video engine stopped unexpectedly. Reload the page and try again.',
    converterFailed: 'Could not complete the conversion. Try another format or file.',
    converterResult: 'Result',
    converterResultHint: 'Playback depends on the codec and browser capabilities.',
    converterDownload: 'Download result',
    fileLabel: 'Choose a video file',
    fileHint: 'MP4, MOV, MKV, WebM, TS · up to 8 GiB · file content is checked independently of its extension',
    choose: 'Choose video',
    skip: 'Skip to tools',
    privacy: 'Video is processed locally in your browser. The file is never uploaded to a server.',
    back: 'All video tools',
    faqTitle: 'Frequently asked questions',
    missing: 'Page not found',
    noFile: 'Choose a video file first.',
    loading: 'Loading the video engine…',
    probe: 'Checking the container and tracks…',
    duration: 'Checking the duration…',
    capabilities: 'Checking codec capabilities…',
    ready: 'Video inspected. The file stayed on your device.',
    cancelled: 'Inspection cancelled.',
    invalid: 'Could not read this video. Check its format and file integrity.',
    unsupported: 'Could not identify a supported video container or video track.',
    engine: 'Could not load the video engine. Reload the page and try again.',
    limits: 'The file is empty or exceeds the current 8 GiB limit.',
    timeout: 'Inspection took too long. Try a smaller file.',
    worker: 'The video engine stopped unexpectedly. Reload the page and try again.',
    details: 'File details',
    fileName: 'File name',
    fileSize: 'Size',
    container: 'Container',
    mime: 'MIME type',
    durationLabel: 'Duration',
    resolution: 'Resolution',
    frameRate: 'Frame rate (estimated)',
    rotation: 'Rotation',
    videoCodec: 'Video codec',
    videoDecode: 'Video decoding',
    bitrate: 'Average bitrate',
    tracks: 'Tracks',
    trackCount: (n: number) => 'Total tracks: ' + n,
    videoTrack: 'Video',
    audioTrack: 'Audio',
    otherTrack: 'Other',
    supported: 'Supported',
    unsupportedDecode: 'This browser cannot decode this track',
    unknown: 'Unknown',
    noTracks: 'No tracks found.',
    truncated: 'Only the first tracks are shown; the complete list is too large.',
    preview: 'Preview',
    previewHint: 'Playback depends on the codec and browser capabilities.',
    encodeVideo: 'Video codecs this browser can encode',
    encodeAudio: 'Audio codecs this browser can encode',
    noCodecs: 'No compatible codecs detected.',
    capabilityHint: 'Video codecs are checked at the current resolution and frame rate; audio codecs at 48 kHz stereo. This does not guarantee compatibility with every container.',
    cancel: 'Cancel inspection',
    faq: [
      ['Which formats are supported?', 'The inspector checks MP4, MOV, MKV, WebM and MPEG-TS. Readability also depends on the container structure and codecs inside the file.'],
      ['Is my video uploaded to a server?', 'No. The file is read locally in your browser in a dedicated Worker. Video content is never sent to a server.'],
      ['Why can a file be inspected but not played?', 'Reading container metadata and decoding a video codec are different operations. The browser may read file details without supporting its codec.'],
      ['Why does the codec list vary?', 'It depends on the browser, device, resolution and frame rate. The inspector reports encoding capabilities for the current settings, but this does not guarantee compatibility with every container.'],
    ],
    converterFaq: [
      ['Which output formats are available?', 'MP4 uses H.264/AAC and WebM uses VP9/Opus when the required codecs are available. WebM may use VP8/Vorbis when the source tracks are already compatible.'],
      ['Is my file uploaded to a server?', 'No. Your browser converts the video on your device and may keep a temporary copy in local storage (OPFS) after download. The next conversion attempts to remove copies older than 24 hours. To remove them manually, clear site data.'],
      ['Why is conversion unavailable?', 'The browser may lack the required encoder or may not be able to decode a source track. In that case, the converter will not start processing.'],
      ['Why can the result be large?', 'The converter changes the container and may re-encode tracks to the selected profile. Use a separate compression tool to reduce file size.'],
    ],
  },
} as const;

function audioExtractionCard(lang: Lang) {
  const tool = audioTools.find(item => item.id === 'audio-extract')!;
  const data = tool[lang];
  const href = directionOrigin('audio') + audioToolPath('extract', lang);
  return '<a class="video-tool-card" data-related-tool="audio-extract" href="' + esc(href) + '">' +
    '<span class="video-tool-card__icon">' + icon(tool.icon, 26) + '</span><span class="video-tool-card__body"><strong>' + esc(lang === 'ru' ? 'Извлечение аудио из видео — MP4 в MP3' : 'Extract audio from video — MP4 to MP3') + '</strong><span>' + esc(data[1]) + '</span><small>' + esc(data[2]) + ' · GOLDLEXX AUDIO</small></span>' +
    '<span class="video-tool-card__arrow">' + icon('arrowRight', 20) + '</span></a>';
}

const videoCatalogIds: CatalogIds = {
  featuredSection: 'video-featured', featuredHeading: 'video-tools-heading',
  compactGrid: 'video-compact', otherHeading: 'video-count', empty: 'video-empty', reset: 'video-reset',
};
const videoCatalogGroups = (lang: Lang) => [
  { id: 'all', label: lang === 'ru' ? 'Все' : 'All' },
  { id: 'convert', label: lang === 'ru' ? 'Конвертация' : 'Conversion' },
  { id: 'edit', label: lang === 'ru' ? 'Редактирование' : 'Editing' },
  { id: 'inspect', label: lang === 'ru' ? 'Информация' : 'Information' },
];
const videoCatalogLabels = (lang: Lang) => ({
  featured: lang === 'ru' ? 'Все инструменты' : 'All tools',
  other: (n: number) => lang === 'ru' ? `Инструментов: ${n}` : `Tools: ${n}`,
  found: (n: number) => lang === 'ru' ? `Найдено: ${n}` : `Found: ${n}`,
  empty: lang === 'ru' ? 'Инструменты не найдены.' : 'No matching tools.',
  reset: lang === 'ru' ? 'Сбросить фильтры' : 'Reset filters',
  action: lang === 'ru' ? 'Открыть' : 'Open',
});
function videoCatalogItems(lang: Lang, base: string): CatalogItem[] {
  // Preserve the accepted catalog order.
  const demandOrder = ['converter', 'video-to-gif', 'compressor', 'trimmer', 'cropper', 'gif-to-video', 'reverse', 'merge', 'speed', 'add-audio', 'resizer', 'subtitles', 'rotator', 'frames', 'watermark', 'mute', 'photo-to-video', 'split', 'loop', 'inspector'];
  const audio = audioTools.find(item => item.id === 'audio-extract')!;
  const [_, description, meta] = audio[lang];
  const title = lang === 'ru' ? 'Извлечение аудио из видео — MP4 в MP3' : 'Extract audio from video — MP4 to MP3';
  return [{
    id: audio.id, direction: 'audio', category: 'convert', iconName: audio.icon,
    href: directionOrigin('audio') + audioToolPath('extract', lang), relatedTool: 'audio-extract',
    title, description, meta: meta + ' · GOLDLEXX AUDIO', featured: false, searchText: title + ' ' + description,
  }, ...[...videoTools].sort((a, b) => demandOrder.indexOf(a.route) - demandOrder.indexOf(b.route)).map(tool => {
    const [title, description, meta] = tool[lang];
    return { id: tool.id, direction: 'video' as const, category: tool.category, iconName: tool.icon,
      href: base.slice(0, -1) + videoToolPath(tool.route, lang),
      title, description, meta, featured: false, searchText: title + ' ' + description };
  })];
}
function catalogContent(lang: Lang, base: string) {
  const t = copy[lang], items = videoCatalogItems(lang, base), groups = videoCatalogGroups(lang);
  return '<main id="main-content" class="main-shell" tabindex="-1"><div class="container utility-home video-home" id="video-catalog">' +
    catalogIntro(t.heading, t.intro) +
    '<div class="directory-toolbar"><div class="cat-tabs" id="video-categories" role="group" aria-label="' +
      esc(lang === 'ru' ? 'Категории инструментов' : 'Tool categories') + '">' + catalogTabs(items, groups) + '</div></div>' +
    catalogSections(items, videoCatalogIds, videoCatalogLabels(lang)) +
    '<div class="privacy-bar"><span class="privacy-bar__icon">' + icon('shield') + '</span><p>' + esc(t.privacy) + '</p></div>' +
    '<section class="u-faq home-faq" aria-labelledby="home-faq-title">' + faqBody(t.faqTitle, t.faq, 'home-faq-title') + '</section></div></main>';
}
export function bindVideoCatalog(lang: Lang, base: string) {
  const tabs = document.getElementById('video-categories');
  if (!tabs) return;
  const items = videoCatalogItems(lang, base);
  bindCatalogFilters({ ids: videoCatalogIds, tabs, searchBoxes: [], items: () => items,
    groups: () => videoCatalogGroups(lang), lang: () => lang, labels: () => videoCatalogLabels(lang), focusReset: 'tab' });
}

function inspectorContent(lang: Lang, base: string) {
  const t = copy[lang];
  const home = base.slice(0, -1) + (lang === 'en' ? '/en/' : '/');
  return '<main id="main-content" class="video-tool-page" tabindex="-1">' + workspaceHeading(t.inspectorTitle, t.back, home, { description: t.inspectorDescription }) +
    '<div class="container video-workspace"><section class="video-panel" aria-labelledby="video-file-heading">' +
    '<h2 id="video-file-heading">' + esc(t.fileLabel) + '</h2>' +
    '<label class="video-file-picker" id="video-file-picker" for="video-file"><span class="video-file-picker__icon">' + icon('upload', 26) + '</span><strong>' + esc(t.fileLabel) + '</strong><small>' + esc(t.fileHint) + '</small><span class="video-file-picker__button">' + esc(t.choose) + '</span>' +
    '<input id="video-file" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/mp2t,.mp4,.m4v,.mov,.mkv,.webm,.ts,.m4s"></label>' +
    '<div class="video-work-actions"><button type="button" class="btn btn--secondary" id="video-cancel" hidden>' + esc(t.cancel) + '</button></div>' +
    '<progress id="video-progress" max="100" aria-label="' + esc(lang === 'ru' ? 'Ход проверки' : 'Inspection progress') + '" hidden></progress>' +
    '<p class="video-status" id="video-status" role="status" aria-live="polite"></p>' +
    '<section class="video-preview-panel" id="video-preview-panel" hidden><h3>' + esc(t.preview) + '</h3><video id="video-preview" controls playsinline preload="metadata" aria-label="' + esc(lang === 'ru' ? 'Предпросмотр видео' : 'Video preview') + '"></video><p class="video-muted">' + esc(t.previewHint) + '</p></section>' +
    '<section class="video-file-info" id="video-file-info" hidden aria-labelledby="video-details-heading"><h3 id="video-details-heading">' + esc(t.details) + '</h3>' +
    '<dl class="video-info-grid">' +
    '<div><dt>' + esc(t.fileName) + '</dt><dd id="video-info-name"></dd></div>' +
    '<div><dt>' + esc(t.fileSize) + '</dt><dd id="video-info-size"></dd></div>' +
    '<div><dt>' + esc(t.container) + '</dt><dd id="video-info-container"></dd></div>' +
    '<div><dt>' + esc(t.mime) + '</dt><dd id="video-info-mime"></dd></div>' +
    '<div><dt>' + esc(t.durationLabel) + '</dt><dd id="video-info-duration"></dd></div>' +
    '<div><dt>' + esc(t.resolution) + '</dt><dd id="video-info-resolution"></dd></div>' +
    '<div><dt>' + esc(t.frameRate) + '</dt><dd id="video-info-fps"></dd></div>' +
    '<div><dt>' + esc(t.rotation) + '</dt><dd id="video-info-rotation"></dd></div>' +
    '<div><dt>' + esc(t.videoCodec) + '</dt><dd id="video-info-codec"></dd></div>' +
    '<div><dt>' + esc(t.videoDecode) + '</dt><dd id="video-info-decode"></dd></div>' +
    '<div><dt>' + esc(t.bitrate) + '</dt><dd id="video-info-bitrate"></dd></div>' +
    '<div><dt>' + esc(t.tracks) + '</dt><dd id="video-info-track-count"></dd></div>' +
    '</dl><h4>' + esc(t.tracks) + '</h4><ul class="video-track-list" id="video-track-list"></ul><p class="video-muted" id="video-track-note" hidden></p>' +
    '<div class="video-capabilities"><h4>' + esc(t.encodeVideo) + '</h4><p id="video-capability-video"></p><h4>' + esc(t.encodeAudio) + '</h4><p id="video-capability-audio"></p><p class="video-muted">' + esc(t.capabilityHint) + '</p></div>' +
    '</section></section><section class="u-faq video-faq">' + faqBody(t.faqTitle, t.faq) + '</section></div></main>';
}

const compressionCopy = {
  ru: {
    title: 'Сжатие видео',
    description: 'Сжимайте видео в MP4 или WebM. Выберите качество и сравните размер до и после обработки.',
    fileLabel: 'Выберите видеофайл для сжатия',
    start: 'Сжать видео',
    cancel: 'Отменить сжатие',
    quality: 'Качество видео',
    high: 'Высокое — больше деталей',
    medium: 'Среднее — баланс качества и размера',
    low: 'Низкое — сильнее сжатие',
    hint: 'Разрешение и аудиодорожки сохраняются, если браузер поддерживает нужные кодеки. Снижение размера не гарантируется для уже сжатого видео.',
    originalSize: 'Исходный размер',
    difference: 'Изменение размера',
    faq: [
      ['Как уменьшить размер видео?', 'Выберите уровень качества. Низкое качество обычно уменьшает размер сильнее, но может ухудшить изображение.'],
      ['Почему результат может оказаться больше?', 'Если исходный файл уже сильно сжат, повторное кодирование может увеличить его размер. Попробуйте другое качество или оставьте оригинал.'],
      ['Сохраняются ли звук и разрешение?', 'Инструмент сохраняет разрешение и все поддерживаемые аудиодорожки. Если сохранить дорожки невозможно, обработка остановится с объяснением.'],
    ],
  },
  en: {
    title: 'Video compressor',
    description: 'Compress video to MP4 or WebM. Select a quality level and compare sizes before and after processing.',
    fileLabel: 'Choose a video file to compress',
    start: 'Compress video',
    cancel: 'Cancel compression',
    quality: 'Video quality',
    high: 'High — more detail',
    medium: 'Medium — balanced quality and size',
    low: 'Low — stronger compression',
    hint: 'Resolution and audio tracks are retained when the necessary codecs are supported. Already compressed videos may not get smaller.',
    originalSize: 'Original size',
    difference: 'Size change',
    faq: [
      ['How do I reduce video size?', 'Choose a quality level. Low quality usually reduces size more, but may degrade the picture.'],
      ['Why can the result be larger?', 'Re-encoding an already compressed video may increase its size. Try another quality level or keep the original.'],
      ['Are audio and resolution preserved?', 'The tool retains resolution and all supported audio tracks. If tracks cannot be preserved, processing stops with an explanation.'],
    ],
  },
} as const;

const trimCopy = {
  ru: {
    title: 'Обрезка видео',
    description: 'Вырежьте нужный фрагмент видео по времени и сохраните его в MP4 или WebM.',
    fileLabel: 'Выберите видеофайл для обрезки',
    start: 'Обрезать видео',
    cancel: 'Отменить обрезку',
    startLabel: 'Начало, сек.',
    endLabel: 'Конец, сек.',
    endPlaceholder: 'До конца видео',
    hint: 'Укажите время в секундах от начала видео. Можно вводить дробные значения. Если конец не указан, сохраняется остаток видео.',
    preview: 'Исходное видео',
    atStart: 'Начало по текущему кадру',
    atEnd: 'Конец по текущему кадру',
    faq: [
      ['Как вырезать фрагмент?', 'Введите начало и конец в секундах или выберите их по текущему времени предпросмотра.'],
      ['Сохраняется ли звук?', 'Видео и звук перекодируются для обрезки. Если сохранить дорожки в выбранном формате невозможно, инструмент сообщит об этом.'],
      ['Насколько точна обрезка?', 'Границы задаются в секундах. Фактическая длительность зависит от кадров видео, аудиосэмплов и кодека.'],
    ],
  },
  en: {
    title: 'Video trimmer',
    description: 'Keep a selected time range and save the clip as MP4 or WebM.',
    fileLabel: 'Choose a video to trim',
    start: 'Trim video',
    cancel: 'Cancel trimming',
    startLabel: 'Start, sec.',
    endLabel: 'End, sec.',
    endPlaceholder: 'End of video',
    hint: 'Enter seconds from the beginning of the video. Decimal values are supported. Leave the end empty to keep the remainder.',
    preview: 'Source video',
    atStart: 'Set start to current time',
    atEnd: 'Set end to current time',
    faq: [
      ['How do I trim a clip?', 'Enter the start and end in seconds or set them from the current preview time.'],
      ['Is audio preserved?', 'Video and audio are re-encoded for trimming. The tool reports an error if tracks cannot be retained in the chosen format.'],
      ['How accurate is trimming?', 'Times are entered in seconds. Actual duration depends on video frames, audio samples and the codec.'],
    ],
  },
} as const;

const cropCopy = {
  ru: { title: 'Кадрирование видео', description: 'Выберите область кадра в пикселях и сохраните видео без лишних краёв.', fileLabel: 'Выберите видео для кадрирования', start: 'Кадрировать видео', cancel: 'Отменить кадрирование', left: 'Слева, пикс.', top: 'Сверху, пикс.', width: 'Ширина, пикс.', height: 'Высота, пикс.', hint: 'Укажите координаты от верхнего левого угла и чётные размеры области. Область должна помещаться в кадр.', preview: 'Область кадрирования', faq: [['Что такое кадрирование?', 'Кадрирование удаляет края изображения, не обрезая видео по времени.'], ['Сохраняется ли звук?', 'Аудиодорожки сохраняются, если выбранный формат и браузер их поддерживают.']] },
  en: { title: 'Video cropper', description: 'Select a pixel rectangle and save the video without unwanted edges.', fileLabel: 'Choose a video to crop', start: 'Crop video', cancel: 'Cancel cropping', left: 'Left, px', top: 'Top, px', width: 'Width, px', height: 'Height, px', hint: 'Enter offsets from the top left and even dimensions. The rectangle must fit inside the frame.', preview: 'Crop area', faq: [['What is cropping?', 'Cropping removes image edges without cutting the video in time.'], ['Is audio preserved?', 'Audio tracks are retained when the chosen format and browser support them.']] },
} as const;

const resizeCopy = {
  ru: { title: 'Изменение разрешения видео', description: 'Установите нужную ширину и высоту кадра и сохраните видео в MP4 или WebM.', fileLabel: 'Выберите видео для изменения разрешения', start: 'Изменить разрешение', cancel: 'Отменить обработку', width: 'Ширина, пикс.', height: 'Высота, пикс.', fit: 'Как вписать изображение', contain: 'Вписать целиком — возможны поля', cover: 'Заполнить кадр — обрезать края', fill: 'Растянуть — изменить пропорции', hint: 'Укажите чётные размеры от 2 до 4096 пикселей, не более 8 847 360 пикселей на кадр. Доступность кодеков зависит от устройства.', preset: 'Готовый размер', original: 'Свои размеры', preview: 'Исходное видео', faq: [['Как сохранить пропорции?', 'Выберите «Вписать целиком», чтобы сохранить весь кадр, или «Заполнить кадр», чтобы сохранить пропорции без полей.'], ['Можно ли повысить качество видео?', 'Увеличение разрешения не восстанавливает утраченные детали.']] },
  en: { title: 'Video resizer', description: 'Set the output frame width and height and save your video as MP4 or WebM.', fileLabel: 'Choose a video to resize', start: 'Resize video', cancel: 'Cancel processing', width: 'Width, px', height: 'Height, px', fit: 'Image fitting', contain: 'Contain — may add borders', cover: 'Cover — crop edges', fill: 'Stretch — change aspect ratio', hint: 'Use even dimensions from 2 to 4096 pixels, up to 8,847,360 pixels per frame. Codec support depends on your device.', preset: 'Size preset', original: 'Custom dimensions', preview: 'Source video', faq: [['How do I preserve the aspect ratio?', 'Choose Contain to keep the entire image, or Cover to fill the frame without borders.'], ['Can I improve video quality?', 'Upscaling cannot restore missing details.']] },
} as const;

const rotateCopy = {
  ru: { title: 'Поворот и отражение видео', description: 'Поверните видео или отразите изображение зеркально и сохраните в MP4 или WebM.', fileLabel: 'Выберите видео для поворота', start: 'Обработать видео', cancel: 'Отменить обработку', preview: 'Исходное видео', angle: 'Поворот по часовой стрелке', mirror: 'Отражение после поворота', none: 'Без отражения', horizontal: 'По горизонтали (слева направо)', vertical: 'По вертикали (сверху вниз)', both: 'По обеим осям', hint: 'Поворот и отражение записываются непосредственно в кадры, без зависимости от метаданных проигрывателя.', faq: [['Можно ли повернуть вертикальное видео?', 'Да. Выберите 90° или 270°, чтобы поменять ширину и высоту местами.'], ['Сохранится ли звук?', 'Аудиодорожки сохраняются, если выбранный формат и браузер поддерживают их.']] },
  en: { title: 'Rotate and flip video', description: 'Rotate or mirror your video and save it as MP4 or WebM.', fileLabel: 'Choose a video to rotate', start: 'Process video', cancel: 'Cancel processing', preview: 'Source video', angle: 'Clockwise rotation', mirror: 'Flip after rotation', none: 'No flip', horizontal: 'Horizontal (left to right)', vertical: 'Vertical (top to bottom)', both: 'Both axes', hint: 'Rotation and flipping are baked into the frames rather than relying on player metadata.', faq: [['Can I rotate a portrait video?', 'Yes. Choose 90° or 270° to swap width and height.'], ['Is audio preserved?', 'Audio tracks are retained when supported by the selected format and browser.']] },
} as const;

const muteCopy = {
  ru: { title: 'Удаление звука из видео', description: 'Удалите все аудиодорожки и сохраните видео без звука в MP4 или WebM.', fileLabel: 'Выберите видео для удаления звука', start: 'Удалить звук', cancel: 'Отменить обработку', preview: 'Исходное видео', hint: 'Все аудиодорожки будут удалены. При совместимом видеокодеке повторное кодирование изображения может не потребоваться.', faq: [['Звук будет удалён полностью?', 'Да. В результате не будет аудиодорожек, а не просто уменьшится громкость.'], ['Изменится ли качество изображения?', 'Если исходный видеокодек совместим с выбранным форматом, можно сохранить закодированное изображение без повторного кодирования. Иначе потребуется конвертация.']] },
  en: { title: 'Remove audio from video', description: 'Remove all audio tracks and save a silent MP4 or WebM video.', fileLabel: 'Choose a video to remove audio from', start: 'Remove audio', cancel: 'Cancel processing', preview: 'Source video', hint: 'All audio tracks will be removed. Compatible video codecs may be copied without re-encoding.', faq: [['Is the audio removed completely?', 'Yes. The output has no audio tracks, rather than just reduced volume.'], ['Will the picture quality change?', 'Compatible encoded video can be copied without re-encoding. Otherwise conversion is required.']] },
} as const;

const gifVideoCopy = {
  ru: { title: 'GIF в видео', description: 'Конвертируйте GIF в MP4 или WebM локально, сохраняя длительность анимации.', fileLabel: 'Выберите GIF-файл', choose: 'Выбрать GIF', fileHint: 'GIF · до 32 МиБ · файл остаётся на устройстве', start: 'Конвертировать GIF', cancel: 'Отменить', preview: 'Исходная анимация', hint: 'Один цикл анимации, до 30 секунд и 300 кадров. Размер до 1920 пикселей по стороне и 2 073 600 пикселей. Прозрачные области заполняются чёрным; звук отсутствует.', faq: [['Сохранится ли анимация?', 'Да, один цикл GIF преобразуется в видео с длительностью исходных кадров.'], ['Почему GIF не повторяется бесконечно?', 'Видео имеет конечную длительность; сохраняется один цикл.']] },
  en: { title: 'GIF to video', description: 'Convert GIF to MP4 or WebM locally while preserving animation duration.', fileLabel: 'Choose a GIF file', choose: 'Choose GIF', fileHint: 'GIF · up to 32 MiB · the file stays on your device', start: 'Convert GIF', cancel: 'Cancel', preview: 'Source animation', hint: 'One animation cycle, up to 30 seconds and 300 frames. Up to 1920 pixels per side and 2,073,600 pixels. Transparent areas become black; no audio is added.', faq: [['Will the animation be preserved?', 'Yes. One GIF cycle is converted to video using the original frame durations.'], ['Why does the GIF not loop forever?', 'A video has a finite duration; one animation cycle is saved.']] },
} as const;

const reverseVideoCopy = {
  ru: { title: 'Реверс видео', description: 'Преобразуйте видео для воспроизведения задом наперёд и скачайте результат в MP4 или WebM.', fileLabel: 'Выберите видео для реверса', start: 'Развернуть видео', cancel: 'Отменить', preview: 'Исходное видео', hint: 'До 30 секунд. Результат без звука, до 1280 пикселей по длинной стороне и до 30 кадров/с. Более крупные исходники уменьшаются с сохранением пропорций. Для длинного видео сначала воспользуйтесь обрезкой.', faq: [['Сохранится ли звук?', 'Нет. Эта версия разворачивает только видеоряд; звуковая дорожка удаляется.'], ['Как обрабатывать длинное видео?', 'Сначала обрежьте нужный фрагмент до 30 секунд, затем выполните реверс.']] },
  en: { title: 'Reverse video', description: 'Play a video backwards and download the result in MP4 or WebM.', fileLabel: 'Choose a video to reverse', start: 'Reverse video', cancel: 'Cancel', preview: 'Source video', hint: 'Up to 30 seconds. Silent output, up to 1280 pixels on the long edge and 30 frames per second. Larger sources are scaled proportionally. Trim longer videos first.', faq: [['Will audio be preserved?', 'No. This version reverses the picture only and removes the audio track.'], ['How do I reverse a longer video?', 'Trim the desired clip to 30 seconds first, then reverse it.']] },
} as const;

const loopCopy = {
  ru: { title: 'Зацикливание видео', description: 'Повторите видео от 2 до 10 раз и сохраните в MP4 или WebM со звуком исходника.', fileLabel: 'Выберите видео', fileHint: 'MP4, MOV, MKV, WebM, TS · до 32 МиБ', start: 'Создать зацикленное видео', cancel: 'Отменить', preview: 'Исходное видео', repetitions: 'Количество воспроизведений (включая первое)', hint: 'До 120 секунд результата и 64 МиБ. Поддерживается одна видеодорожка и до одной аудиодорожки. Совместимые дорожки копируются без перекодирования; иначе выполняется конвертация. Переходы между повторами не добавляются.', faq: [['Сохраняется ли звук?', 'Да, при наличии совместимой или конвертируемой аудиодорожки.'], ['Будет ли видео бесконечным?', 'Нет. Выберите количество повторов; результат — обычный видеофайл.']] },
  en: { title: 'Loop video', description: 'Repeat a video 2–10 times and save it as MP4 or WebM with its original audio.', fileLabel: 'Choose a video', fileHint: 'MP4, MOV, MKV, WebM, TS · up to 32 MiB', start: 'Create looped video', cancel: 'Cancel', preview: 'Source video', repetitions: 'Number of plays (including the first)', hint: 'Up to 120 seconds and 64 MiB of output. One video track and at most one audio track are supported. Compatible tracks are copied; otherwise conversion is required. No transitions are added.', faq: [['Is audio preserved?', 'Yes, if an audio track is present and compatible or convertible.'], ['Will the video repeat forever?', 'No. Select the number of plays; the result is a regular video file.']] },
} as const;

const speedCopy = {
  ru: { title: 'Изменение скорости видео', description: 'Ускорьте или замедлите видео от 0,25× до 4×, сохранив синхронизацию изображения и звука.', fileLabel: 'Выберите видео', fileHint: 'MP4, MOV, MKV, WebM, TS · до 32 МиБ', start: 'Изменить скорость', cancel: 'Отменить', preview: 'Исходное видео', factor: 'Скорость воспроизведения', audio: 'Звук', keep: 'Сохранить с изменением тональности', mute: 'Удалить звук', hint: 'До 120 секунд и 64 МиБ результата. Видео перекодируется в 24 FPS, исходные пропорции сохраняются, длинная сторона — до 1920 пикселей. При изменении скорости звука меняется и его тональность. Поддерживается до одной моно- или стереодорожки.', faq: [['Сохранится ли звук?', 'Да, звук меняет скорость вместе с видео. Тональность также изменяется; можно отключить звук.'], ['Какой будет длительность?', 'При скорости 2× видео станет вдвое короче, при 0,5× — вдвое длиннее.']] },
  en: { title: 'Change video speed', description: 'Speed up or slow down video from 0.25× to 4× with synchronized picture and audio.', fileLabel: 'Choose a video', fileHint: 'MP4, MOV, MKV, WebM, TS · up to 32 MiB', start: 'Change speed', cancel: 'Cancel', preview: 'Source video', factor: 'Playback speed', audio: 'Audio', keep: 'Keep audio with pitch change', mute: 'Remove audio', hint: 'Up to 120 seconds and 64 MiB of output. Video is re-encoded at 24 FPS with original proportions, up to 1920 pixels on the long edge. Audio pitch changes with speed. Up to one mono or stereo audio track is supported.', faq: [['Will audio be preserved?', 'Yes, audio changes speed along with the video. Pitch changes too; you can also mute it.'], ['What will the duration be?', 'At 2× the video is half as long; at 0.5× it is twice as long.']] },
} as const;

const soundCopy = {
  ru: { title: 'Добавление звука к видео', description: 'Добавьте музыку или замените аудиодорожку видео в браузере. Настройте громкость и сохраните MP4 или WebM.', fileLabel: 'Выберите видео', fileHint: 'MP4, MOV, MKV, WebM, TS · до 32 МиБ', start: 'Сохранить видео со звуком', cancel: 'Отменить', preview: 'Исходное видео', audio: 'Выберите аудиофайл', mode: 'Режим звука', replace: 'Заменить исходный звук', mix: 'Смешать с исходным звуком', volume: 'Громкость новой дорожки, %', original: 'Громкость исходной дорожки, %', hint: 'Аудио начинается с начала видео. Длинная дорожка обрезается, короткая дополняется тишиной. При смешивании исходный звук продолжается. До 32 МиБ на файл, 120 секунд видео и 64 МиБ результата. Видео перекодируется в 24 FPS, до Full HD. Моно/стерео; итоговый звук — стерео.', faq: [['Можно ли сохранить исходный звук?', 'Да. Выберите смешивание и настройте громкость обеих дорожек.'], ['Что если музыка длиннее видео?', 'Она обрезается до длительности видео.']] },
  en: { title: 'Add audio to video', description: 'Add music or replace a video audio track locally. Adjust track volumes and export MP4 or WebM.', fileLabel: 'Choose a video', fileHint: 'MP4, MOV, MKV, WebM, TS · up to 32 MiB', start: 'Save video with audio', cancel: 'Cancel', preview: 'Source video', audio: 'Choose an audio file', mode: 'Audio mode', replace: 'Replace original audio', mix: 'Mix with original audio', volume: 'New track volume, %', original: 'Original track volume, %', hint: 'Audio starts at the beginning of the video. Longer audio is trimmed; shorter audio is padded with silence. In mix mode the original sound continues. Up to 32 MiB per file, 120 seconds of video and 64 MiB of output. Video is re-encoded at 24 FPS, up to Full HD. Mono/stereo inputs; stereo output.', faq: [['Can I keep the original audio?', 'Yes. Choose mix mode and adjust both track volumes.'], ['What if the music is longer than the video?', 'It is trimmed to the video duration.']] },
} as const;

function converterContent(lang: Lang, base: string, compress = false, trim = false, crop = false, resize = false, rotate = false, mute = false, gifVideo = false, reverse = false, loop = false, speed = false, sound = false, layer?: 'subtitles'|'watermark') {
  const title = layer && videoToolCopy(layer,lang);
  const ru=lang==='ru';
  const t = copy[lang];
  const c = compressionCopy[lang];
  const tr = trimCopy[lang];
  const cr = cropCopy[lang];
  const rz = resizeCopy[lang];
  const ro = rotateCopy[lang];
  const mu = muteCopy[lang];
  const gv = gifVideoCopy[lang];
  const rv = reverseVideoCopy[lang];
  const lp = loopCopy[lang];
  const sp = speedCopy[lang];
  const sd = soundCopy[lang];
  const home = base.slice(0, -1) + (lang === 'en' ? '/en/' : '/');
  return '<main id="main-content" class="video-tool-page" tabindex="-1">' + workspaceHeading(title ? title[0] : sound ? sd.title : speed ? sp.title : loop ? lp.title : reverse ? rv.title : gifVideo ? gv.title : mute ? mu.title : rotate ? ro.title : resize ? rz.title : crop ? cr.title : trim ? tr.title : compress ? c.title : t.converterTitle, t.back, home, { description: title ? title[1] : sound ? sd.description : speed ? sp.description : loop ? lp.description : reverse ? rv.description : gifVideo ? gv.description : mute ? mu.description : rotate ? ro.description : resize ? rz.description : crop ? cr.description : trim ? tr.description : compress ? c.description : t.converterDescription }) +
    '<div class="container video-workspace"><section class="video-panel" aria-labelledby="video-converter-heading">' +
    '<h2 id="video-converter-heading">' + esc(sound ? sd.fileLabel : speed ? sp.fileLabel : loop ? lp.fileLabel : reverse ? rv.fileLabel : gifVideo ? gv.fileLabel : mute ? mu.fileLabel : rotate ? ro.fileLabel : resize ? rz.fileLabel : crop ? cr.fileLabel : trim ? tr.fileLabel : compress ? c.fileLabel : t.converterFileLabel) + '</h2>' +
    '<label class="video-file-picker" id="video-converter-picker" for="video-converter-file"><span class="video-file-picker__icon">' + icon('upload', 26) + '</span><strong>' + esc(sound ? sd.fileLabel : speed ? sp.fileLabel : loop ? lp.fileLabel : reverse ? rv.fileLabel : gifVideo ? gv.fileLabel : mute ? mu.fileLabel : rotate ? ro.fileLabel : resize ? rz.fileLabel : crop ? cr.fileLabel : trim ? tr.fileLabel : compress ? c.fileLabel : t.converterFileLabel) + '</strong><small>' + esc(sound ? sd.fileHint : speed ? sp.fileHint : loop ? lp.fileHint : gifVideo ? gv.fileHint : t.converterFileHint) + '</small><span class="video-file-picker__button">' + esc(gifVideo ? gv.choose : t.choose) + '</span>' +
    '<input id="video-converter-file" type="file" accept="' + (gifVideo ? 'image/gif,.gif' : 'video/mp4,video/quicktime,video/webm,video/x-matroska,video/mp2t,.mp4,.m4v,.mov,.mkv,.webm,.ts,.m4s') + '"></label>' +
    (gifVideo ? '<section class="video-preview-panel" id="video-gif-source-panel" hidden><h3>' + esc(gv.preview) + '</h3><img id="video-gif-source" alt="' + esc(gv.preview) + '"></section><p id="gif-video-hint" class="video-muted">' + esc(gv.hint) + '</p>' : '') +
    '<div class="video-converter-file-details" id="video-converter-file-details" hidden><strong id="video-converter-file-name"></strong><span id="video-converter-file-size"></span></div>' +
    (crop ? '<section class="video-preview-panel" id="video-crop-source-panel" hidden><h3>' + esc(cr.preview) + '</h3><video id="video-crop-source" controls playsinline preload="metadata" aria-label="' + esc(cr.preview) + '"></video><canvas id="video-crop-area" hidden aria-label="' + esc(cr.preview) + '"></canvas><p class="video-muted" id="video-crop-dimensions"></p></section>' : '') +
    (layer || resize || rotate || mute || reverse || loop || speed || sound ? '<section class="video-preview-panel" id="video-trim-source-panel" hidden><h3>' + esc(sound ? sd.preview : speed ? sp.preview : loop ? lp.preview : reverse ? rv.preview : mute ? mu.preview : rotate ? ro.preview : rz.preview) + '</h3><video id="video-trim-source" controls playsinline preload="metadata" aria-label="' + esc(sound ? sd.preview : speed ? sp.preview : loop ? lp.preview : reverse ? rv.preview : mute ? mu.preview : rotate ? ro.preview : rz.preview) + '"></video><p class="video-muted" id="video-trim-duration"></p></section>' : '') +
    (trim ? '<section class="video-preview-panel" id="video-trim-source-panel" hidden><h3>' + esc(tr.preview) + '</h3><video id="video-trim-source" controls playsinline preload="metadata" aria-label="' + esc(tr.preview) + '"></video><div class="video-work-actions"><button type="button" class="btn btn--secondary" id="video-trim-use-start" disabled>' + esc(tr.atStart) + '</button><button type="button" class="btn btn--secondary" id="video-trim-use-end" disabled>' + esc(tr.atEnd) + '</button></div><p class="video-muted" id="video-trim-duration"></p></section>' : '') +
    '<div class="video-converter-settings"><label for="video-converter-format">' + esc(t.converterOutputLabel) + '</label>' +
    '<select id="video-converter-format" aria-describedby="video-converter-output-hint"><option value="mp4">MP4 · H.264 / AAC</option><option value="webm">WebM · VP9 / Opus</option></select>' +
    '<p class="video-muted" id="video-converter-output-hint">' + esc(t.converterOutputHint) + '</p>' +
    (layer ? overlayControls(layer,ru) : '') +
    (compress ? '<label for="video-compression-quality">' + esc(c.quality) + '</label><select id="video-compression-quality" aria-describedby="video-compression-hint"><option value="high">' + esc(c.high) + '</option><option value="medium" selected>' + esc(c.medium) + '</option><option value="low">' + esc(c.low) + '</option><option value="target">'+(ru?'Целевой размер':'Target size')+'</option></select><div id="target-wrap" hidden><label for="target-mb">'+(ru?'Целевой размер, МБ (1 МБ = 1 000 000 байт). Оценка по битрейту, без гарантии. Возможны два прохода и снижение битрейта видео и звука. Один видеопоток SDR, до одной аудиодорожки.':'Max MB (1 MB = 1,000,000 bytes). Bitrate estimate, not guaranteed. Up to two passes; video and audio bitrates may be reduced. One SDR video, up to one audio track.')+'</label><input id="target-mb" type="number" step=".01" min=".01" max="500" value="10"></div><p class="video-muted" id="video-compression-hint">' + esc(c.hint) + '</p>' : '') +
    (sound ? '<label for="video-sound-file">' + esc(sd.audio) + '</label><input id="video-sound-file" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm"><label for="video-sound-mode">' + esc(sd.mode) + '</label><select id="video-sound-mode"><option value="replace">' + esc(sd.replace) + '</option><option value="mix">' + esc(sd.mix) + '</option></select><label for="video-sound-volume">' + esc(sd.volume) + '</label><input id="video-sound-volume" type="number" min="0" max="100" step="1" value="100" inputmode="numeric"><label for="video-sound-original">' + esc(sd.original) + '</label><input id="video-sound-original" type="number" min="0" max="100" step="1" value="50" inputmode="numeric" disabled><p class="video-muted" id="video-sound-hint">' + esc(sd.hint) + '</p>' : '') +
    (speed ? '<label for="video-speed-factor">' + esc(sp.factor) + '</label><select id="video-speed-factor">' + [0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4].map(n => '<option value="' + n + '"' + (n === 2 ? ' selected' : '') + '>' + n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US') + '×</option>').join('') + '</select><label for="video-speed-audio">' + esc(sp.audio) + '</label><select id="video-speed-audio"><option value="keep">' + esc(sp.keep) + '</option><option value="mute">' + esc(sp.mute) + '</option></select><p class="video-muted" id="video-speed-hint">' + esc(sp.hint) + '</p>' : '') +
    (loop ? '<label for="video-loop-count">' + esc(lp.repetitions) + '</label><select id="video-loop-count">' + Array.from({ length: 9 }, (_, i) => '<option value="' + (i + 2) + '">' + (i + 2) + '</option>').join('') + '</select><p class="video-muted" id="video-loop-hint">' + esc(lp.hint) + '</p>' : '') +
    (reverse ? '<p class="video-muted" id="video-reverse-hint">' + esc(rv.hint) + '</p>' : '') +
    (mute ? '<p class="video-muted" id="video-mute-hint">' + esc(mu.hint) + '</p>' : '') +
    (rotate ? '<label for="video-rotate-angle">' + esc(ro.angle) + '</label><select id="video-rotate-angle"><option value="0">0°</option><option value="90" selected>90°</option><option value="180">180°</option><option value="270">270°</option></select><label for="video-rotate-mirror">' + esc(ro.mirror) + '</label><select id="video-rotate-mirror">' + (['none', 'horizontal', 'vertical', 'both'] as const).map(value => '<option value="' + value + '">' + esc(ro[value]) + '</option>').join('') + '</select><p class="video-muted">' + esc(ro.hint) + '</p>' : '') +
    (resize ? '<label for="video-resize-preset">' + esc(rz.preset) + '</label><select id="video-resize-preset"><option value="custom">' + esc(rz.original) + '</option><option value="1920x1080">1920 × 1080 (1080p)</option><option value="1280x720">1280 × 720 (720p)</option><option value="854x480">854 × 480 (480p)</option><option value="1080x1920">1080 × 1920 (9:16)</option><option value="1080x1080">1080 × 1080 (1:1)</option><option value="3840x2160">3840 × 2160 (4K)</option></select><div class="video-crop-settings"><div><label for="video-resize-width">' + esc(rz.width) + '</label><input id="video-resize-width" type="number" min="2" max="4096" step="2" inputmode="numeric" aria-describedby="video-resize-hint"></div><div><label for="video-resize-height">' + esc(rz.height) + '</label><input id="video-resize-height" type="number" min="2" max="4096" step="2" inputmode="numeric" aria-describedby="video-resize-hint"></div></div><label for="video-resize-fit">' + esc(rz.fit) + '</label><select id="video-resize-fit"><option value="contain">' + esc(rz.contain) + '</option><option value="cover">' + esc(rz.cover) + '</option><option value="fill">' + esc(rz.fill) + '</option></select><p class="video-muted" id="video-resize-hint">' + esc(rz.hint) + '</p>' : '') +
    (crop ? '<div class="video-crop-settings">' + (['left', 'top', 'width', 'height'] as const).map(key => '<div><label for="video-crop-' + key + '">' + esc(cr[key]) + '</label><input id="video-crop-' + key + '" type="number" min="' + (key === 'left' || key === 'top' ? '0' : '2') + '" step="' + (key === 'left' || key === 'top' ? '1' : '2') + '" value="' + (key === 'left' || key === 'top' ? '0' : '') + '" inputmode="numeric" aria-describedby="video-crop-hint"></div>').join('') + '</div><p class="video-muted" id="video-crop-hint">' + esc(cr.hint) + '</p>' : '') +
    (trim ? '<label for="video-trim-start">' + esc(tr.startLabel) + '</label><input id="video-trim-start" type="number" min="0" step="0.001" value="0" inputmode="decimal" aria-describedby="video-trim-hint"><label for="video-trim-end">' + esc(tr.endLabel) + '</label><input id="video-trim-end" type="number" min="0" step="0.001" inputmode="decimal" placeholder="' + esc(tr.endPlaceholder) + '" aria-describedby="video-trim-hint"><p class="video-muted" id="video-trim-hint">' + esc(tr.hint) + '</p>' : '') + '</div>' +
    '<div class="video-work-actions"><button type="button" class="btn btn--primary" id="video-converter-start" disabled>' + esc(sound ? sd.start : speed ? sp.start : loop ? lp.start : reverse ? rv.start : gifVideo ? gv.start : mute ? mu.start : rotate ? ro.start : resize ? rz.start : crop ? cr.start : trim ? tr.start : compress ? c.start : t.converterStart) + '</button><button type="button" class="btn btn--secondary" id="video-converter-cancel" hidden>' + esc(sound ? sd.cancel : speed ? sp.cancel : loop ? lp.cancel : reverse ? rv.cancel : gifVideo ? gv.cancel : mute ? mu.cancel : rotate ? ro.cancel : resize ? rz.cancel : crop ? cr.cancel : trim ? tr.cancel : compress ? c.cancel : t.converterCancel) + '</button></div>' +
    '<progress id="video-converter-progress" max="100" aria-label="' + esc(mute ? (lang === 'ru' ? 'Ход удаления звука' : 'Audio removal progress') : rotate ? (lang === 'ru' ? 'Ход обработки' : 'Processing progress') : resize ? (lang === 'ru' ? 'Ход обработки' : 'Resizing progress') : crop ? (lang === 'ru' ? 'Ход кадрирования' : 'Cropping progress') : trim ? (lang === 'ru' ? 'Ход обрезки' : 'Trimming progress') : compress ? (lang === 'ru' ? 'Ход сжатия' : 'Compression progress') : (lang === 'ru' ? 'Ход конвертации' : 'Conversion progress')) + '" hidden></progress>' +
    '<p class="video-status" id="video-converter-status" role="status" aria-live="polite"></p>' +
    '<section class="video-converter-result" id="video-converter-result" hidden aria-labelledby="video-converter-result-heading"><h3 id="video-converter-result-heading">' + esc(t.converterResult) + '</h3>' +
    '<dl class="video-info-grid"><div><dt>' + esc(t.fileName) + '</dt><dd id="video-converter-result-name"></dd></div><div><dt>' + esc(t.fileSize) + '</dt><dd id="video-converter-result-size"></dd></div><div><dt>' + esc(t.videoCodec) + '</dt><dd id="video-converter-result-video-codec"></dd></div><div><dt>' + esc(t.audioTrack) + '</dt><dd id="video-converter-result-audio-codec"></dd></div>' + (compress ? '<div><dt>' + esc(c.originalSize) + '</dt><dd id="video-compression-original"></dd></div><div><dt>' + esc(c.difference) + '</dt><dd id="video-compression-difference"></dd></div>' : '') + '</dl>' +
    '<video id="video-converter-preview" controls playsinline preload="metadata" aria-label="' + esc(lang === 'ru' ? 'Предпросмотр результата' : 'Converted video preview') + '"></video>' +
    '<p class="video-muted">' + esc(t.converterResultHint) + '</p><a class="btn btn--primary video-converter-download" id="video-converter-download" hidden>' + esc(t.converterDownload) + '</a></section>' +
    '</section>' + (!layer && !compress && !trim && !crop && !resize && !rotate && !mute && !gifVideo && !reverse && !loop && !speed && !sound ? '<section class="video-tool-section video-faq" aria-labelledby="video-related-audio-heading"><h2 id="video-related-audio-heading">' + esc(lang === 'ru' ? 'Нужен только звук?' : 'Only need the audio?') + '</h2><div class="video-tool-grid">' + audioExtractionCard(lang) + '</div></section>' : '') + '<section class="u-faq video-faq">' + faqBody(t.faqTitle, sound ? [...sd.faq, t.converterFaq[1]] : speed ? [...sp.faq, t.converterFaq[1]] : loop ? [...lp.faq, t.converterFaq[1]] : reverse ? [...rv.faq, t.converterFaq[1]] : gifVideo ? [...gv.faq, t.converterFaq[1]] : mute ? [...mu.faq, t.converterFaq[1]] : rotate ? [...ro.faq, t.converterFaq[1]] : resize ? [...rz.faq, t.converterFaq[1]] : crop ? [...cr.faq, t.converterFaq[1]] : trim ? [...tr.faq, t.converterFaq[1]] : compress ? [...c.faq, t.converterFaq[1]] : t.converterFaq) + '</section></div></main>';
}

const frameCopy = {
  ru: { title: 'Извлечение кадров из видео', description: 'Сохраните выбранный кадр видео в исходном разрешении в формате PNG или JPEG.', file: 'Выберите видео', time: 'Время от начала видео, сек.', current: 'Использовать текущий момент', format: 'Формат изображения', start: 'Извлечь кадр', cancel: 'Отменить', preview: 'Исходное видео', result: 'Извлечённый кадр', download: 'Скачать изображение', hint: 'Укажите время вручную или выберите момент в проигрывателе. Извлекается один кадр за операцию, до 4096 пикселей по стороне и 8 847 360 пикселей на кадр.', faq: [['Какой формат выбрать?', 'PNG сохраняет изображение без потерь при записи, JPEG обычно занимает меньше места.'], ['Можно ли сохранить несколько кадров?', 'Да, последовательно выбирайте разные моменты и скачивайте каждый кадр.']] },
  en: { title: 'Extract frames from video', description: 'Choose a moment and save a PNG or JPEG frame at its original resolution.', file: 'Choose a video', time: 'Time from start of video, seconds', current: 'Use current playback time', format: 'Image format', start: 'Extract frame', cancel: 'Cancel', preview: 'Source video', result: 'Extracted frame', download: 'Download image', hint: 'Enter a time or choose a moment in the player. Extract one frame at a time, up to 4096 pixels per side and 8,847,360 pixels per frame.', faq: [['Which format should I choose?', 'PNG uses lossless image encoding; JPEG usually produces a smaller file.'], ['Can I save multiple frames?', 'Yes. Choose different moments and download each frame in turn.']] },
} as const;

const gifCopy = {
  ru: { title: 'Видео в GIF', description: 'Преобразуйте MP4, MOV, WebM или другой поддерживаемый видеофайл в анимированный GIF локально в браузере.', file: 'Выберите видео', time: 'Начало фрагмента, сек.', current: 'Использовать текущий момент', format: 'Размер по длинной стороне, пикс.', start: 'Создать GIF', cancel: 'Отменить', preview: 'Исходное видео', result: 'Анимированный GIF', download: 'Скачать GIF', duration: 'Длительность, сек. (до 10)', fps: 'Частота кадров', hint: 'Укажите начало и длительность до 10 секунд. Пустая длительность — до конца видео, но не более 10 секунд. GIF повторяется автоматически, звук не сохраняется.', faq: [['Почему GIF может быть больше видео?', 'GIF хранит кадры с ограниченной палитрой и сжимается иначе, чем MP4. Уменьшите размер или частоту кадров.'], ['Есть ли звук?', 'Нет. Формат GIF не поддерживает звук.']] },
  en: { title: 'Video to GIF', description: 'Convert MP4, MOV, WebM or another supported video file to an animated GIF locally in your browser.', file: 'Choose a video', time: 'Clip start, seconds', current: 'Use current playback time', format: 'Long edge, pixels', start: 'Create GIF', cancel: 'Cancel', preview: 'Source video', result: 'Animated GIF', download: 'Download GIF', duration: 'Duration, seconds (up to 10)', fps: 'Frame rate', hint: 'Set a start time and duration up to 10 seconds. Leave duration empty to use the remaining video, up to 10 seconds. GIF loops automatically and contains no audio.', faq: [['Why can GIF be larger than video?', 'GIF uses a limited palette and compresses differently from MP4. Reduce the size or frame rate.'], ['Does GIF have sound?', 'No. The GIF format does not support audio.']] },
} as const;

function frameContent(lang: Lang, base: string, gif = false) {
  const t = copy[lang], c = gif ? gifCopy[lang] : frameCopy[lang];
  const home = base.slice(0, -1) + (lang === 'en' ? '/en/' : '/');
  return '<main id="main-content" class="video-tool-page" tabindex="-1">' + workspaceHeading(c.title, t.back, home, { description: c.description }) +
    '<div class="container video-workspace"><section class="video-panel" aria-labelledby="video-frame-heading"><h2 id="video-frame-heading">' + esc(c.file) + '</h2>' +
    '<label class="video-file-picker" id="video-frame-picker" for="video-frame-file"><span class="video-file-picker__icon">' + icon('upload', 26) + '</span><strong>' + esc(c.file) + '</strong><small>' + esc(t.converterFileHint) + '</small><span class="video-file-picker__button">' + esc(t.choose) + '</span><input id="video-frame-file" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/mp2t,.mp4,.m4v,.mov,.mkv,.webm,.ts,.m4s"></label>' +
    '<p class="video-muted" id="video-frame-file-name"></p><section class="video-preview-panel" id="video-frame-source-panel" hidden><h3>' + esc(c.preview) + '</h3><video id="video-frame-source" controls playsinline preload="metadata" aria-label="' + esc(c.preview) + '"></video><div class="video-work-actions"><button type="button" class="btn btn--secondary" id="video-frame-current" disabled>' + esc(c.current) + '</button></div><p class="video-muted" id="video-frame-duration"></p></section>' +
    '<div class="video-converter-settings"><label for="video-frame-time">' + esc(c.time) + '</label><input id="video-frame-time" type="number" min="0" step="0.001" value="0" inputmode="decimal" aria-describedby="video-frame-hint">' + (gif ? '<label for="video-gif-duration">' + esc(gifCopy[lang].duration) + '</label><input id="video-gif-duration" type="number" min="0.1" max="10" step="0.1" inputmode="decimal"><label for="video-gif-fps">' + esc(gifCopy[lang].fps) + '</label><select id="video-gif-fps"><option value="5">5 FPS</option><option value="10" selected>10 FPS</option><option value="15">15 FPS</option></select><label for="video-frame-format">' + esc(c.format) + '</label><select id="video-frame-format"><option value="320">320</option><option value="480" selected>480</option><option value="640">640</option></select>' : '<label for="video-frame-format">' + esc(c.format) + '</label><select id="video-frame-format"><option value="png">PNG</option><option value="jpeg">JPEG</option></select>') + '<p class="video-muted" id="video-frame-hint">' + esc(c.hint) + '</p></div>' +
    '<div class="video-work-actions"><button type="button" class="btn btn--primary" id="video-frame-start" disabled>' + esc(c.start) + '</button><button type="button" class="btn btn--secondary" id="video-frame-cancel" hidden>' + esc(c.cancel) + '</button></div><p class="video-status" id="video-frame-status" role="status" aria-live="polite"></p>' +
    '<section class="video-converter-result" id="video-frame-result" hidden><h3>' + esc(c.result) + '</h3><p class="video-muted" id="video-frame-details"></p><img id="video-frame-image" alt="' + esc(c.result) + '"><a class="btn btn--primary video-converter-download" id="video-frame-download">' + esc(c.download) + '</a></section></section><section class="u-faq video-faq">' + faqBody(t.faqTitle, [...c.faq, t.converterFaq[1]]) + '</section></div></main>';
}

const slideshowCopy = {
  ru: { title: 'Видео из фотографий', description: 'Создайте видео из фотографий в MP4 или WebM прямо в браузере. Настройте порядок снимков, длительность и пропорции кадра.', choose: 'Добавить фотографии', pickerButton: 'Выбрать фотографии', fileHint: 'JPEG, PNG, WebP · от 2 до 20 фото · до 20 МиБ каждое и 100 МиБ суммарно', order: 'Порядок фотографий', seconds: 'Длительность показа каждого фото, сек.', aspect: 'Размер видео', fit: 'Заполнение кадра', contain: 'Вписать целиком', cover: 'Заполнить с обрезкой', format: 'Формат результата', start: 'Создать видео', cancel: 'Отменить', result: 'Готовое видео', download: 'Скачать видео', hint: 'От 1 до 5 секунд на фото, до 60 секунд суммарно. Чёрный фон при вписывании; без звука и переходов. Файлы не отправляются на сервер.', faq: [['Можно ли поменять порядок?', 'Да. Используйте кнопки вверх и вниз рядом с фотографиями.'], ['Как сделать вертикальное видео?', 'Выберите 720 × 1280 (9:16). При вписывании снимки сохраняются целиком.']] },
  en: { title: 'Photo to video', description: 'Create MP4 or WebM videos from photos in your browser. Choose image order, slide duration and aspect ratio.', choose: 'Add photos', pickerButton: 'Choose photos', fileHint: 'JPEG, PNG, WebP · 2–20 photos · up to 20 MiB each and 100 MiB total', order: 'Photo order', seconds: 'Time per photo, seconds', aspect: 'Video dimensions', fit: 'Image fit', contain: 'Fit entire image', cover: 'Fill and crop', format: 'Output format', start: 'Create video', cancel: 'Cancel', result: 'Finished video', download: 'Download video', hint: '1–5 seconds per photo, up to 60 seconds total. Black background when fitting; no audio or transitions. Files never leave your device.', faq: [['Can I rearrange the photos?', 'Yes. Use the up and down buttons next to each photo.'], ['How do I make a vertical video?', 'Choose 720 × 1280 (9:16). Fit mode keeps the whole image visible.']] },
} as const;

const mergeCopy = {
  ru: { ...slideshowCopy.ru, title: 'Объединение видео', description: 'Соедините MP4, MOV, WebM и другие поддерживаемые видео в один файл. Выберите порядок, пропорции и формат результата.', choose: 'Добавить видео', pickerButton: 'Выбрать клипы', fileHint: '2–10 клипов · до 32 МиБ каждый · до 100 МиБ суммарно', order: 'Порядок клипов', start: 'Объединить видео', hint: 'До 120 секунд и 64 МиБ результата. Видео приводятся к общему размеру и 24 FPS. Сохраняется основная моно- или стереодорожка; для клипов без звука добавляется тишина. Без переходов. Файлы остаются на устройстве.', faq: [['Можно ли объединить видео разных размеров?', 'Да, клипы приводятся к выбранному разрешению с вписыванием или обрезкой.'], ['Сохранится ли звук?', 'Да, основная моно- или стереодорожка сохраняется в одном стереотреке.']] },
  en: { ...slideshowCopy.en, title: 'Merge videos', description: 'Join MP4, MOV, WebM and other supported videos into one file. Choose clip order, aspect ratio and output format.', choose: 'Add videos', pickerButton: 'Choose videos', fileHint: '2–10 clips · up to 32 MiB each · up to 100 MiB total', order: 'Clip order', start: 'Merge videos', hint: 'Up to 120 seconds and 64 MiB of output. Clips are normalized to the selected dimensions and 24 FPS. Primary mono or stereo audio is preserved; silent clips get silence. No transitions. Files remain on your device.', faq: [['Can I join videos of different sizes?', 'Yes, clips are normalized to the selected dimensions with fit or crop.'], ['Is audio preserved?', 'Yes, the primary mono or stereo audio is retained in a single stereo track.']] },
} as const;

function slideshowContent(lang: Lang, base: string, merge = false) {
  const t = copy[lang], c = merge ? mergeCopy[lang] : slideshowCopy[lang];
  const home = base.slice(0, -1) + (lang === 'en' ? '/en/' : '/');
  return '<main id="main-content" class="video-tool-page" tabindex="-1">' + workspaceHeading(c.title, t.back, home, { description: c.description }) +
    '<div class="container video-workspace"><section class="video-panel" aria-labelledby="video-slideshow-heading"><h2 id="video-slideshow-heading">' + esc(c.choose) + '</h2>' +
    '<label class="video-file-picker" id="video-slideshow-picker" for="video-slideshow-file"><span class="video-file-picker__icon">' + icon('upload', 26) + '</span><strong>' + esc(c.choose) + '</strong><small>' + esc(c.fileHint) + '</small><span class="video-file-picker__button">' + esc(c.pickerButton) + '</span><input id="video-slideshow-file" type="file" accept="' + (merge ? 'video/mp4,video/quicktime,video/webm,video/x-matroska,video/mp2t,.mp4,.m4v,.mov,.mkv,.webm,.ts' : 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp') + '" multiple' + (merge ? ' data-merge="true"' : '') + '></label>' +
    '<section class="video-preview-panel" id="video-slideshow-photos" hidden><h3>' + esc(c.order) + '</h3><ol id="video-slideshow-list" class="video-slideshow-list"></ol></section>' +
    '<div class="video-converter-settings">' + (merge ? '' : '<label for="video-slideshow-seconds">' + esc(c.seconds) + '</label>') + '<input id="video-slideshow-seconds" type="' + (merge ? 'hidden' : 'number') + '" min="1" max="5" step="1" value="3" inputmode="numeric">' +
    '<label for="video-slideshow-size">' + esc(c.aspect) + '</label><select id="video-slideshow-size"><option value="1280x720">1280 × 720 (16:9)</option><option value="720x1280">720 × 1280 (9:16)</option><option value="1080x1080">1080 × 1080 (1:1)</option><option value="1920x1080">1920 × 1080 (16:9)</option><option value="1080x1920">1080 × 1920 (9:16)</option></select>' +
    '<label for="video-slideshow-fit">' + esc(c.fit) + '</label><select id="video-slideshow-fit"><option value="contain">' + esc(c.contain) + '</option><option value="cover">' + esc(c.cover) + '</option></select>' +
    '<label for="video-slideshow-format">' + esc(c.format) + '</label><select id="video-slideshow-format"><option value="mp4">MP4 · H.264</option><option value="webm">WebM · VP9 / VP8</option></select><p class="video-muted">' + esc(c.hint) + '</p><p id="video-slideshow-duration" class="video-muted" aria-live="polite"></p></div>' +
    '<div class="video-work-actions"><button type="button" class="btn btn--primary" id="video-slideshow-start" disabled>' + esc(c.start) + '</button><button type="button" class="btn btn--secondary" id="video-slideshow-cancel" hidden>' + esc(c.cancel) + '</button></div>' +
    '<progress id="video-slideshow-progress" max="100" aria-label="' + esc(lang === 'ru' ? 'Ход обработки' : 'Processing progress') + '" hidden></progress><p id="video-slideshow-status" class="video-status" role="status" aria-live="polite"></p>' +
    '<section class="video-converter-result" id="video-slideshow-result" hidden><h3>' + esc(c.result) + '</h3><video id="video-slideshow-preview" controls playsinline preload="metadata" aria-label="' + esc(c.result) + '"></video><p class="video-muted" id="video-slideshow-details"></p><a class="btn btn--primary video-converter-download" id="video-slideshow-download">' + esc(c.download) + '</a></section></section><section class="u-faq video-faq">' + faqBody(t.faqTitle, [...c.faq, t.converterFaq[1]]) + '</section></div></main>';
}

const splitCopy = {
  ru: { title: 'Разделение видео', description: 'Разделите видео на несколько файлов в формате MP4 или WebM по количеству частей, длительности или отметкам времени.', choose: 'Выберите видео', fileHint: 'MP4, MOV, MKV, WebM, TS · до 32 МиБ', preview: 'Исходное видео', mode: 'Способ разделения', count: 'На равные части', interval: 'По длительности частей', marks: 'По отметкам времени', countLabel: 'Количество частей', intervalLabel: 'Длительность части, сек.', marksLabel: 'Отметки в секундах через точку с запятой', current: 'Добавить текущий момент', format: 'Формат результата', start: 'Разделить видео', cancel: 'Отменить', result: 'Готовые части', hint: 'От 2 до 10 частей, каждая не короче 0,25 секунды. До 120 секунд исходного видео и 64 МиБ суммарного результата. Последняя часть может быть короче заданного интервала. Видео и звук перекодируются для точной обрезки.', faq: [['Части сохраняются отдельно?', 'Да. Каждую часть можно скачать отдельно.'], ['Как задать точные границы?', 'Выберите отметки времени и введите секунды через точку с запятой, например 5; 12,5; 20.']] },
  en: { title: 'Split video', description: 'Split a video into separate MP4 or WebM files by number of parts, duration or custom timestamps.', choose: 'Choose a video', fileHint: 'MP4, MOV, MKV, WebM, TS · up to 32 MiB', preview: 'Source video', mode: 'Split method', count: 'Equal parts', interval: 'By part duration', marks: 'Custom timestamps', countLabel: 'Number of parts', intervalLabel: 'Part duration, seconds', marksLabel: 'Timestamps in seconds, separated by semicolons', current: 'Add current playback time', format: 'Output format', start: 'Split video', cancel: 'Cancel', result: 'Finished parts', hint: '2–10 parts, each at least 0.25 seconds. Up to 120 seconds of input and 64 MiB of total output. The last part may be shorter than the interval. Video and audio are re-encoded for accurate trimming.', faq: [['Are the parts saved separately?', 'Yes. Download each part individually.'], ['How do I set exact boundaries?', 'Choose custom timestamps and enter seconds separated by semicolons, e.g. 5; 12.5; 20.']] },
} as const;

function splitContent(lang: Lang, base: string) {
  const t = copy[lang], c = splitCopy[lang];
  const home = base.slice(0, -1) + (lang === 'en' ? '/en/' : '/');
  return '<main id="main-content" class="video-tool-page" tabindex="-1">' + workspaceHeading(c.title, t.back, home, { description: c.description }) +
    '<div class="container video-workspace"><section class="video-panel" aria-labelledby="video-split-heading"><h2 id="video-split-heading">' + esc(c.choose) + '</h2>' +
    '<label class="video-file-picker" id="video-split-picker" for="video-split-file"><span class="video-file-picker__icon">' + icon('upload', 26) + '</span><strong>' + esc(c.choose) + '</strong><small>' + esc(c.fileHint) + '</small><span class="video-file-picker__button">' + esc(t.choose) + '</span><input id="video-split-file" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/mp2t,.mp4,.m4v,.mov,.mkv,.webm,.ts"></label>' +
    '<section class="video-preview-panel" id="video-split-source-panel" hidden><h3>' + esc(c.preview) + '</h3><video id="video-split-source" controls playsinline preload="metadata" aria-label="' + esc(c.preview) + '"></video><p class="video-muted" id="video-split-duration"></p></section>' +
    '<div class="video-converter-settings"><label for="video-split-mode">' + esc(c.mode) + '</label><select id="video-split-mode"><option value="count">' + esc(c.count) + '</option><option value="interval">' + esc(c.interval) + '</option><option value="marks">' + esc(c.marks) + '</option></select>' +
    '<div id="video-split-count-fields"><label for="video-split-count">' + esc(c.countLabel) + '</label><input id="video-split-count" type="number" min="2" max="10" step="1" value="2"></div>' +
    '<div id="video-split-interval-fields" hidden><label for="video-split-interval">' + esc(c.intervalLabel) + '</label><input id="video-split-interval" type="number" min="0.25" max="120" step="0.01" value="10"></div>' +
    '<div id="video-split-marks-fields" hidden><label for="video-split-marks">' + esc(c.marksLabel) + '</label><input id="video-split-marks" type="text" maxlength="160" placeholder="5; 12.5; 20"><button type="button" class="btn btn--secondary" id="video-split-current" disabled>' + esc(c.current) + '</button></div>' +
    '<label for="video-split-format">' + esc(c.format) + '</label><select id="video-split-format"><option value="mp4">MP4 · H.264 / AAC</option><option value="webm">WebM · VP9 / Opus</option></select><p class="video-muted">' + esc(c.hint) + '</p></div>' +
    '<div class="video-work-actions"><button type="button" class="btn btn--primary" id="video-split-start" disabled>' + esc(c.start) + '</button><button type="button" class="btn btn--secondary" id="video-split-cancel" hidden>' + esc(c.cancel) + '</button></div>' +
    '<progress id="video-split-progress" max="100" aria-label="' + esc(lang === 'ru' ? 'Ход обработки' : 'Processing progress') + '" hidden></progress><p id="video-split-status" class="video-status" role="status" aria-live="polite"></p>' +
    '<section class="video-converter-result" id="video-split-result" hidden><h3>' + esc(c.result) + '</h3><ol id="video-split-list" class="video-split-list"></ol></section></section><section class="u-faq video-faq">' + faqBody(t.faqTitle, [...c.faq, t.converterFaq[1]]) + '</section></div></main>';
}

export function renderVideoHtml(
  template: string,
  lang: Lang,
  base: string,
  missing = false,
  tool?: VideoRoute,
  production = false,
  siteOrigin?: string,
) {
  const t = copy[lang];
  if (production && !siteOrigin) throw new Error('Production VIDEO pages require SITE_ORIGIN');
  const root = siteOrigin?.replace(/\/$/, '') ?? '';
  const route = tool ? videoToolPath(tool, lang) : (lang === 'en' ? '/en/' : '/');
  const canonical = root + base.slice(0, -1) + route;
  const ruUrl = root + base.slice(0, -1) + (tool ? videoToolPath(tool, 'ru') : '/');
  const enUrl = root + base.slice(0, -1) + (tool ? videoToolPath(tool, 'en') : '/en/');
  const robots = production && !missing ? 'index,follow' : 'noindex,nofollow';
  const layer = tool==='subtitles'||tool==='watermark'?tool:undefined;
  const toolTitle = layer ? videoToolCopy(layer,lang)[0] : tool === 'split' ? splitCopy[lang].title : tool === 'add-audio' ? soundCopy[lang].title : tool === 'speed' ? speedCopy[lang].title : tool === 'merge' ? mergeCopy[lang].title : tool === 'loop' ? loopCopy[lang].title : tool === 'photo-to-video' ? slideshowCopy[lang].title : tool === 'reverse' ? reverseVideoCopy[lang].title : tool === 'gif-to-video' ? gifVideoCopy[lang].title : tool === 'video-to-gif' ? gifCopy[lang].title : tool === 'frames' ? frameCopy[lang].title : tool === 'mute' ? muteCopy[lang].title : tool === 'rotator' ? rotateCopy[lang].title : tool === 'resizer' ? resizeCopy[lang].title : tool === 'cropper' ? cropCopy[lang].title : tool === 'trimmer' ? trimCopy[lang].title : tool === 'compressor' ? compressionCopy[lang].title : tool === 'converter' ? t.converterTitle : t.inspectorTitle;
  const toolDescription = layer ? videoToolCopy(layer,lang)[1] : tool === 'split' ? splitCopy[lang].description : tool === 'add-audio' ? soundCopy[lang].description : tool === 'speed' ? speedCopy[lang].description : tool === 'merge' ? mergeCopy[lang].description : tool === 'loop' ? loopCopy[lang].description : tool === 'photo-to-video' ? slideshowCopy[lang].description : tool === 'reverse' ? reverseVideoCopy[lang].description : tool === 'gif-to-video' ? gifVideoCopy[lang].description : tool === 'video-to-gif' ? gifCopy[lang].description : tool === 'frames' ? frameCopy[lang].description : tool === 'mute' ? muteCopy[lang].description : tool === 'rotator' ? rotateCopy[lang].description : tool === 'resizer' ? resizeCopy[lang].description : tool === 'cropper' ? cropCopy[lang].description : tool === 'trimmer' ? trimCopy[lang].description : tool === 'compressor' ? compressionCopy[lang].description : tool === 'converter' ? t.converterDescription : t.inspectorDescription;
  const title = missing ? t.missing : tool ? toolTitle + ' — GOLDLEXX VIDEO' : t.title + ' — GOLDLEXX';
  const description = missing ? t.description : tool ? toolDescription : t.description;
  const schema = production && !missing ? [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: tool ? toolTitle + ' — GOLDLEXX VIDEO' : 'GOLDLEXX VIDEO TOOLS',
      url: canonical,
      inLanguage: lang,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0' },
      description,
    },
    ...(tool ? [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: lang === 'en' ? 'Video tools' : 'Видеоинструменты', item: root + base.slice(0, -1) + (lang === 'en' ? '/en/' : '/') },
        { '@type': 'ListItem', position: 2, name: toolTitle, item: canonical },
      ],
    }] : []),
  ] : [];
  const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src 'self'; child-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const head = (production ? '<meta http-equiv="Content-Security-Policy" content="' + csp + '">' : '') +
    '<meta name="referrer" content="no-referrer"><meta name="robots" content="' + robots + '"><title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(description) + '">' +
    (production && !missing
      ? '<link rel="canonical" href="' + esc(canonical) + '">' +
        '<link rel="alternate" hreflang="ru" href="' + esc(ruUrl) + '">' +
        '<link rel="alternate" hreflang="en" href="' + esc(enUrl) + '">' +
        '<link rel="alternate" hreflang="x-default" href="' + esc(ruUrl) + '">' +
        '<meta property="og:type" content="website"><meta property="og:site_name" content="GOLDLEXX VIDEO TOOLS">' +
        '<meta property="og:locale" content="' + (lang === 'ru' ? 'ru_RU' : 'en_US') + '">' +
        '<meta property="og:title" content="' + esc(title) + '"><meta property="og:description" content="' + esc(description) + '">' +
        '<meta property="og:url" content="' + esc(canonical) + '">' +
        '<meta name="twitter:card" content="summary">'
      : '') +
    (schema.length ? '<script type="application/ld+json">' + JSON.stringify(schema).replaceAll('<', '\\u003c') + '</script>' : '');
  const content = missing
    ? '<main id="main-content" class="video-workspace" tabindex="-1"><h1 id="video-title">' + esc(t.missing) + '</h1><a class="btn btn--primary" href="' + esc(base + (lang === 'en' ? 'en/' : '')) + '">' + esc(t.back) + '</a></main>'
    : layer ? converterContent(lang,base,false,false,false,false,false,false,false,false,false,false,false,layer) : tool === 'split' ? splitContent(lang, base) : tool === 'add-audio' ? converterContent(lang, base, false, false, false, false, false, false, false, false, false, false, true) : tool === 'speed' ? converterContent(lang, base, false, false, false, false, false, false, false, false, false, true) : tool === 'merge' ? slideshowContent(lang, base, true) : tool === 'loop' ? converterContent(lang, base, false, false, false, false, false, false, false, false, true) : tool === 'photo-to-video' ? slideshowContent(lang, base) : tool === 'reverse' ? converterContent(lang, base, false, false, false, false, false, false, false, true) : tool === 'gif-to-video' ? converterContent(lang, base, false, false, false, false, false, false, true) : tool === 'video-to-gif' ? frameContent(lang, base, true) : tool === 'frames' ? frameContent(lang, base) : tool === 'mute' ? converterContent(lang, base, false, false, false, false, false, true) : tool === 'rotator' ? converterContent(lang, base, false, false, false, false, true) : tool === 'resizer' ? converterContent(lang, base, false, false, false, true) : tool === 'cropper' ? converterContent(lang, base, false, false, true) : tool === 'trimmer' ? converterContent(lang, base, false, true) : tool === 'compressor' ? converterContent(lang, base, true) : tool === 'converter' ? converterContent(lang, base) : tool === 'inspector' ? inspectorContent(lang, base) : catalogContent(lang, base);

  return template.replace(/<html lang="[^"]*"/i, '<html lang="' + lang + '"')
    .replace('<!--VIDEO_HEAD-->', () => head)
    .replace('<!--VIDEO_SKIP-->', () => esc(t.skip))
    .replace('<div id="shared-header-slot"></div>', () => renderHeader(lang, base, 'video', tool))
    .replace('<!--VIDEO_CONTENT-->', () => content)
    .replace('<div id="shared-footer-slot"></div>', () => renderFooter(lang, base, true, 'video'));
}

function overlayControls(kind:string, ru:boolean){
  const subs=kind==='subtitles';
  return '<fieldset class="video-converter-settings" id="overlay" data-kind="'+kind+'"><legend>'+
    (ru?'Наложение • SDR до 10 минут, 2 Мп, одна видеодорожка и до одной аудиодорожки':'Overlay • SDR up to 10 min, 2 MP, one video and at most one audio track')+'</legend>'+
    (subs?'<label for="layer-file">'+(ru?'Вшивание навсегда: SRT/VTT, UTF-8 до 256 КиБ, без разметки, до 2000 реплик по 3 строки × 64 знака, до 6 строк на кадр':'Permanent burn-in: SRT/VTT, UTF-8 up to 256 KiB, plain text, 2000 cues, 3 lines × 64 characters each, up to 6 lines per frame')+'</label><input id="layer-file" type="file" accept=".srt,.vtt"><label for="layer-offset">'+(ru?'Сдвиг, с (−60…60)':'Offset, s (−60…60)')+'</label><input id="layer-offset" type="number" step=".001" min="-60" max="60" value="0">':
      '<label for="layer-text">'+(ru?'Текст':'Text')+'</label><input type="text" id="layer-text" maxlength="48"><label for="layer-file">'+(ru?'Логотип вместо текста':'Logo instead of text')+' (PNG/JPEG ≤4 MiB, 2048×2048)</label><input type="file" id="layer-file" accept="image/png,image/jpeg"><label for="layer-position">'+(ru?'Положение':'Position')+'</label><select id="layer-position"><option value="br">↘</option><option value="bl">↙</option><option value="tr">↗</option><option value="tl">↖</option><option value="center">⊙</option></select><label for="layer-scale">'+(ru?'Масштаб':'Scale')+', %</label><input type="range" min="5" max="60" value="25" id="layer-scale"><label for="layer-opacity">'+(ru?'Непрозрачность':'Opacity')+', %</label><input type="range" min="5" max="100" value="85" id="layer-opacity">')+
    '<p class="video-muted">'+(ru?'Предпросмотр: выберите кадр в плеере выше. HDR не поддерживается. Реплики за пределами видео пропускаются.':'Preview: seek in the player above. HDR is unsupported. Cues outside the video are skipped.')+'</p><canvas id="layer-frame" hidden></canvas><p role="status" id="layer-note"></p></fieldset>';
}

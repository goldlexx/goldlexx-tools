import type { Lang } from '../i18n.ts';
import { escapeCatalogText as esc, faqBody } from '../ui/catalog-components.ts';
import { icon } from '../ui/icons.ts';
import { renderHeader, renderFooter, workspaceHeading } from '../ui/shell.ts';
import { videoToolPath, type VideoRoute } from './registry.ts';

const copy = {
  ru: {
    title: 'Видеоинструменты в браузере',
    description: 'Бесплатные инструменты для видео: проверка параметров, кодеков и дорожек. Файлы обрабатываются на вашем устройстве.',
    heading: 'Инструменты для видео',
    intro: 'Проверяйте параметры видео прямо в браузере. Без регистрации, загрузки файлов на сервер и водяных знаков.',
    inspectorTitle: 'Информация о видео',
    inspectorDescription: 'Узнайте контейнер, кодеки, разрешение, длительность, частоту кадров и аудиодорожки.',
    fileLabel: 'Выберите видеофайл',
    fileHint: 'MP4, MOV, MKV, WebM, TS · до 8 ГБ · содержимое проверяется независимо от расширения',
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
    limits: 'Файл пустой или превышает текущий лимит 8 ГБ.',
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
      ['Видео загружается на сервер?', 'Нет. Файл читается локально в браузере через отдельный Worker. На сервер не отправляется содержимое видео.'],
      ['Почему файл можно проверить, но нельзя воспроизвести?', 'Чтение метаданных контейнера и декодирование видеокодека — разные операции. Браузер может прочитать сведения о файле, но не поддерживать его кодек.'],
      ['Почему список кодеков различается?', 'Список зависит от браузера, устройства, разрешения и частоты кадров. Inspector показывает возможности кодирования для текущих параметров, но это не гарантирует совместимость с каждым контейнером.'],
    ],
  },
  en: {
    title: 'Video tools in your browser',
    description: 'Free video tools to inspect media properties, codecs and tracks. Files are processed on your device.',
    heading: 'Video tools',
    intro: 'Inspect video files right in your browser. No sign-up, server uploads or watermarks.',
    inspectorTitle: 'Video inspector',
    inspectorDescription: 'Inspect the container, codecs, resolution, duration, frame rate and audio tracks.',
    fileLabel: 'Choose a video file',
    fileHint: 'MP4, MOV, MKV, WebM, TS · up to 8 GB · file content is checked independently of its extension',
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
    limits: 'The file is empty or exceeds the current 8 GB limit.',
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
  },
} as const;

function catalogContent(lang: Lang, base: string) {
  const t = copy[lang];
  const href = base.slice(0, -1) + videoToolPath('inspector', lang);
  return '<main id="main-content" class="video-home" tabindex="-1"><div class="container video-home__inner">' +
    '<section class="video-intro"><span class="video-eyebrow">GOLDLEXX VIDEO</span><h1 id="video-title">' + esc(t.heading) + '</h1><p>' + esc(t.intro) + '</p>' +
    '<div class="video-privacy-note">' + icon('shield', 20) + '<span>' + esc(t.privacy) + '</span></div></section>' +
    '<section class="video-tool-section" aria-labelledby="video-tools-heading"><h2 id="video-tools-heading">' + esc(lang === 'ru' ? 'Инструменты' : 'Tools') + '</h2>' +
    '<div class="video-tool-grid"><a class="video-tool-card" href="' + esc(href) + '">' +
    '<span class="video-tool-card__icon">' + icon('video', 26) + '</span><span class="video-tool-card__body"><strong>' + esc(t.inspectorTitle) + '</strong><span>' + esc(t.inspectorDescription) + '</span><small>MP4 · MOV · MKV · WebM · TS</small></span>' +
    '<span class="video-tool-card__arrow">' + icon('arrowRight', 20) + '</span></a></div></section>' +
    '<section class="u-faq video-faq">' + faqBody(t.faqTitle, t.faq) + '</section></div></main>';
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
  const title = missing ? t.missing : tool ? t.inspectorTitle + ' — GOLDLEXX VIDEO' : t.title + ' — GOLDLEXX';
  const description = missing ? t.description : tool ? t.inspectorDescription : t.description;
  const schema = production && !missing ? [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: tool ? t.inspectorTitle + ' — GOLDLEXX VIDEO' : 'GOLDLEXX VIDEO TOOLS',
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
        { '@type': 'ListItem', position: 2, name: t.inspectorTitle, item: canonical },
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
    : tool ? inspectorContent(lang, base) : catalogContent(lang, base);

  return template.replace(/<html lang="[^"]*"/i, '<html lang="' + lang + '"')
    .replace('<!--VIDEO_HEAD-->', () => head)
    .replace('<!--VIDEO_SKIP-->', () => esc(t.skip))
    .replace('<div id="shared-header-slot"></div>', () => renderHeader(lang, base, 'video', tool))
    .replace('<!--VIDEO_CONTENT-->', () => content)
    .replace('<div id="shared-footer-slot"></div>', () => renderFooter(lang, base, true, 'video'));
}

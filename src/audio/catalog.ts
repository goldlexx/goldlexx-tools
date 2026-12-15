import type { Lang } from '../i18n.ts';
import { catalogIntro, catalogTab, escapeCatalogText as esc, faqBody } from '../ui/catalog-components.ts';
import { icon } from '../ui/icons.ts';
import { renderHeader, renderFooter, workspaceHeading } from '../ui/shell.ts';
import { audioCategories, audioTools, audioToolPath, type AudioRoute } from './registry.ts';
import { audioLandings, type AudioLanding } from './landings.ts';

const copy = {
  ru: { title: 'Инструменты для аудио в браузере', description: 'Бесплатно, без регистрации. Файлы остаются на вашем устройстве.',
    planned: 'В разработке', reset: 'Сбросить фильтры', tools: 'Аудиоинструменты', filters: 'Категории инструментов',
    empty: 'Инструменты не найдены.', skip: 'Перейти к инструментам',
    privacy: 'Аудиофайлы обрабатываются локально в браузере. Они не отправляются на сервер.', faq: 'Частые вопросы',
    missing: 'Страница не найдена', back: 'К инструментам', convertTitle: 'Конвертер аудио и MP3',
    convertDescription: 'Преобразуйте аудиозапись в MP3, WAV, FLAC, M4A или Ogg Opus.',
    fileLabel: 'Выберите аудиофайл', fileHint: 'До 128 МБ · MP3, WAV, FLAC, OGG, Opus, M4A — в зависимости от браузера',
    convert: 'Преобразовать', cancel: 'Отменить', output: 'Результат', download: 'Скачать аудио',
    working: 'Обработка выполняется в браузере…', probing: 'Проверяем аудиофайл…', ready: 'Файл готов к обработке.',
    noFile: 'Сначала выберите аудиофайл.', invalid: 'Не удалось прочитать аудиофайл. Проверьте формат и целостность файла.',
    unsupported: 'Этот формат или аудиокодек не поддерживается данным браузером.',
    limits: 'Файл или результат превышает текущие ограничения. Попробуйте файл меньшего размера или длительности.',
    quota: 'Недостаточно локального хранилища. Освободите место и попробуйте снова.',
    engine: 'Не удалось загрузить аудиодвижок. Обновите страницу и повторите попытку.',
    failed: 'Не удалось обработать файл. Попробуйте другую запись.',
    cancelled: 'Обработка отменена.', details: 'Параметры исходного файла', outputReady: 'Аудиофайл готов к скачиванию.',
    backToCatalog: 'Все инструменты', speedTitle: 'Скорость аудио', speedDescription: 'Ускоряйте и замедляйте запись, сохраняя высоту голоса и музыки.', speedValue: 'Скорость воспроизведения', speedHelp: 'Выберите значение от 0,5× до 2×. Высота тона сохраняется.', speedRun: 'Изменить скорость', speedWorking: 'Меняем скорость с сохранением высоты тона…', speedProcessing: 'Обрабатываем аудио в браузере…', speedFinalizing: 'Сохраняем WAV…', speedDone: 'Запись с новой скоростью готова.', speedSource: 'Исходная длительность', speedResult: 'Длительность результата', speedPitch: 'Высота тона сохраняется', speedEstimate: 'Новая длительность', volumeTitle: 'Громкость аудио', volumeDescription: 'Измените уровень громкости или нормализуйте пики записи.', volumeGain: 'Изменение громкости', volumeGainHelp: 'Сдвиньте ползунок, чтобы увеличить или уменьшить уровень.', volumeGainValue: 'Усиление', volumeModeGain: 'Изменить громкость вручную', volumeModeNormalize: 'Пиковая нормализация', volumeTarget: 'Целевой пик, dBFS', volumeTargetHelp: 'Пиковый уровень готовой записи. Например, −1 dBFS оставляет небольшой запас до цифрового максимума.', volumeProtect: 'Защита от клиппинга', volumeProtectHelp: 'Если усиление перегружает сигнал, автоматически снизить его до безопасного пикового уровня.', volumeRun: 'Обработать аудио', volumeAnalyzing: 'Анализируем пиковый уровень…', volumeApplying: 'Применяем настройки громкости…', volumeFinalizing: 'Сохраняем WAV…', volumeDone: 'Обработанная запись готова.', volumeSourcePeak: 'Пик исходника', volumeOutputPeak: 'Пик результата', volumeAppliedGain: 'Фактическое усиление', volumeClippingPrevented: 'Клиппинг предотвращён: усиление автоматически снижено.', volumeSilent: 'В исходной записи цифровая тишина.', volumePeak: 'Пиковый уровень', volumeManual: 'Ручное усиление', volumeNormalization: 'Пиковая нормализация', volumeNoClip: 'Защита от клиппинга выключена.', mergeTitle: 'Объединение аудио', mergeDescription: 'Соедините несколько аудиофайлов в одну запись и задайте их порядок.', mergeFileLabel: 'Выберите аудиофайлы', mergeFileHint: 'От 2 до 20 файлов · общий размер до 128 МБ · WAV, MP3, FLAC, OGG, Opus, M4A — в зависимости от браузера', mergeOrder: 'Порядок объединения', mergeAtLeast: 'Выберите не менее двух аудиофайлов.', mergeTooMany: 'Можно объединить не более 20 файлов за один раз.', mergeTooLarge: 'Общий размер выбранных файлов не должен превышать 128 МБ.', mergeReady: 'Файлы готовы к объединению.', mergeSomeInvalid: 'Некоторые файлы не удалось прочитать. Удалите их или выберите другие.', mergeWorking: 'Объединяем записи в браузере…', mergeRun: 'Объединить файлы', mergeDone: 'Объединённая запись готова к скачиванию.', mergeUp: 'Вверх', mergeDown: 'Вниз', mergeRemove: 'Удалить', mergeSummary: 'Файлов: {count} · Общий размер: {size} · Длительность: {duration}', mergeChecking: 'Проверяем файл {index} из {total}…', mergeOutput: 'Результат: WAV · PCM 16-bit · 48 кГц · стерео', trimTitle: 'Обрезка аудио', trimDescription: 'Выберите начало и конец фрагмента, который нужно сохранить.', trimStart: 'Начало, сек.', trimEnd: 'Конец, сек.', trimRun: 'Обрезать аудио', trimRangeInvalid: 'Укажите корректный диапазон внутри длительности записи.', trimSource: 'Исходная запись', trimDone: 'Фрагмент готов к скачиванию.', sampleRate: 'Частота', channels: 'Каналы', duration: 'Длительность', codec: 'Кодек',
    mono: 'моно', stereo: 'стерео', unknown: 'неизвестно', bytes: 'Размер' },
  en: { title: 'Audio tools in your browser', description: 'Free, no sign-up. Files stay on your device.',
    planned: 'In development', reset: 'Reset filters', tools: 'Audio tools', filters: 'Tool categories',
    empty: 'No matching tools.', skip: 'Skip to tools',
    privacy: 'Audio files are processed locally in your browser. They are never uploaded to a server.', faq: 'Frequently asked questions',
    missing: 'Page not found', back: 'Back to tools', convertTitle: 'Audio and MP3 converter',
    convertDescription: 'Convert an audio recording to MP3, WAV, FLAC, M4A or Ogg Opus.',
    fileLabel: 'Choose an audio file', fileHint: 'Up to 128 MB · MP3, WAV, FLAC, OGG, Opus, M4A — depending on your browser',
    convert: 'Convert', cancel: 'Cancel', output: 'Result', download: 'Download audio',
    working: 'Processing locally in your browser…', probing: 'Checking audio file…', ready: 'File is ready to process.',
    noFile: 'Choose an audio file first.', invalid: 'Could not read this audio file. Check its format and integrity.',
    unsupported: 'This format or audio codec is not supported by this browser.',
    limits: 'The file or output exceeds current limits. Try a smaller or shorter file.',
    quota: 'Not enough local storage. Free up space and try again.',
    engine: 'Could not load the audio engine. Reload the page and try again.',
    failed: 'Could not process this file. Try another recording.',
    cancelled: 'Processing cancelled.', details: 'Source file details', outputReady: 'Audio file is ready to download.',
    backToCatalog: 'All tools', speedTitle: 'Audio speed', speedDescription: 'Speed up or slow down a recording while preserving voice and music pitch.', speedValue: 'Playback speed', speedHelp: 'Choose a value from 0.5× to 2×. Pitch is preserved.', speedRun: 'Change speed', speedWorking: 'Changing speed while preserving pitch…', speedProcessing: 'Processing audio in your browser…', speedFinalizing: 'Saving WAV…', speedDone: 'The recording with the new speed is ready.', speedSource: 'Original duration', speedResult: 'Result duration', speedPitch: 'Pitch is preserved', speedEstimate: 'New duration', volumeTitle: 'Audio volume', volumeDescription: 'Adjust the recording level or normalize its peaks.', volumeGain: 'Volume adjustment', volumeGainHelp: 'Move the slider to increase or decrease the level.', volumeGainValue: 'Gain', volumeModeGain: 'Adjust volume manually', volumeModeNormalize: 'Peak normalization', volumeTarget: 'Target peak, dBFS', volumeTargetHelp: 'Peak level of the finished recording. For example, −1 dBFS leaves a little headroom below digital maximum.', volumeProtect: 'Clipping protection', volumeProtectHelp: 'If the requested gain would overload the signal, automatically reduce it to a safe peak level.', volumeRun: 'Process audio', volumeAnalyzing: 'Analyzing peak level…', volumeApplying: 'Applying volume settings…', volumeFinalizing: 'Saving WAV…', volumeDone: 'The processed recording is ready.', volumeSourcePeak: 'Source peak', volumeOutputPeak: 'Output peak', volumeAppliedGain: 'Applied gain', volumeClippingPrevented: 'Clipping prevented: gain was automatically reduced.', volumeSilent: 'The source recording is digital silence.', volumePeak: 'Peak level', volumeManual: 'Manual gain', volumeNormalization: 'Peak normalization', volumeNoClip: 'Clipping protection is off.', mergeTitle: 'Merge audio', mergeDescription: 'Combine several audio files into one recording and arrange their order.', mergeFileLabel: 'Choose audio files', mergeFileHint: '2 to 20 files · 128 MB total · WAV, MP3, FLAC, OGG, Opus, M4A — depending on your browser', mergeOrder: 'Merge order', mergeAtLeast: 'Choose at least two audio files.', mergeTooMany: 'You can merge up to 20 files at a time.', mergeTooLarge: 'The total size of selected files must not exceed 128 MB.', mergeReady: 'Files are ready to merge.', mergeSomeInvalid: 'Some files could not be read. Remove them or choose different files.', mergeWorking: 'Merging recordings in your browser…', mergeRun: 'Merge files', mergeDone: 'The merged recording is ready to download.', mergeUp: 'Move up', mergeDown: 'Move down', mergeRemove: 'Remove', mergeSummary: 'Files: {count} · Total size: {size} · Duration: {duration}', mergeChecking: 'Checking file {index} of {total}…', mergeOutput: 'Output: WAV · PCM 16-bit · 48 kHz · stereo', trimTitle: 'Trim audio', trimDescription: 'Choose the start and end of the section you want to keep.', trimStart: 'Start, sec.', trimEnd: 'End, sec.', trimRun: 'Trim audio', trimRangeInvalid: 'Choose a valid range within the recording duration.', trimSource: 'Original recording', trimDone: 'The trimmed audio is ready to download.', sampleRate: 'Sample rate', channels: 'Channels', duration: 'Duration', codec: 'Codec',
    mono: 'mono', stereo: 'stereo', unknown: 'unknown', bytes: 'Size' },
} as const;
const faq = {
  ru: [
    ['Какие форматы можно открыть?', 'Проверяются реальные возможности браузера. Поддержка MP3, FLAC, OGG, Opus и M4A зависит от браузера и кодека.'],
    ['Куда отправляется файл?', 'Никуда. Декодирование и кодирование выполняются локально в выделенном Worker.'],
    ['Какие выходные форматы доступны?', 'MP3, WAV PCM16, FLAC, M4A и Ogg Opus (если нативный кодек доступен).'],
  ],
  en: [
    ['Which formats can I open?', 'The browser is checked at runtime. MP3, FLAC, OGG, Opus and M4A support depends on the browser and codec.'],
    ['Where is my file uploaded?', 'Nowhere. Decoding and encoding run locally in a dedicated Worker.'],
    ['Which output formats are available?', 'MP3, WAV PCM16, FLAC, M4A and Ogg Opus (if the native encoder is available).'],
  ],
} as const;
// Google US monthly search estimates (OpenSEO, 2026-12-15); one representative query per tool.
export const audioDemandOrder = [
  'audio-convert','audio-extract','audio-record','audio-trim','audio-ringtone',
  'audio-split','audio-reverse','audio-compress','audio-merge','audio-pitch',
  'audio-speed','audio-equalizer','audio-metadata','audio-denoise','audio-volume','audio-silence',
] as const satisfies readonly (typeof audioTools[number]['id'])[];
function audioLandingLinks(lang:Lang,base:string) {
  const title=lang==='ru'?'Популярные конвертации':'Popular conversions';
  const prefix=base+(lang==='en'?'en/':'');
  return '<section class="u-section" aria-labelledby="audio-conversions-heading"><h2 class="u-section-title" id="audio-conversions-heading">'+esc(title)+'</h2><div class="audio-converter-actions">'+audioLandings.map(item=>'<a class="btn btn--secondary" href="'+esc(prefix+item.slug+'/')+'">'+esc(item[lang].title)+'</a>').join('')+'</div></section>';
}
export function audioCatalogContent(lang: Lang, base: string) {
  const t = copy[lang];
  const cards = [...audioTools].sort((a,b) => audioDemandOrder.indexOf(a.id) - audioDemandOrder.indexOf(b.id)).map(tool => {
    const [title, description, meta] = tool[lang];
    const attrs = ' data-audio-category="'+tool.category+'"';
    const footer = '<div class="audio-tool-card__footer"><small>'+esc(meta)+'</small>'+
      (tool.route ? '' : '<span class="audio-tool-status">'+esc(t.planned)+'</span>')+'</div>';
    const body = '<span class="tool-card__icon">'+icon(tool.icon,24)+'</span><div class="tool-card__body"><h3 class="compact-tile__title">'+esc(title)+'</h3>'+
      '<p>'+esc(description)+'</p>'+footer+'</div>';
    return tool.route
      ? '<a class="tool-card compact-tile audio-active-card" href="'+esc(base.slice(0,-1)+audioToolPath(tool.route,lang))+'"'+attrs+'>'+body+'</a>'
      : '<article class="tool-card compact-tile audio-planned-card"'+attrs+'>'+body+'</article>';
  }).join('');
  const tabs = Object.entries(audioCategories).map(([id, names]) => catalogTab(id,names[lang],id==='all'?audioTools.length:audioTools.filter(tool=>tool.category===id).length,id==='all')).join('');
  return '<div class="container utility-home audio-home" id="audio-catalog">'+catalogIntro(t.title,t.description)+
    '<div class="directory-toolbar"><div class="cat-tabs" id="audio-categories" role="group" aria-label="'+esc(t.filters)+'">'+tabs+'</div></div>'+
    '<section class="u-section" aria-labelledby="audio-tools-heading"><h2 class="u-section-title" id="audio-tools-heading">'+esc(t.tools)+'</h2>'+
    '<div class="compact-grid audio-grid">'+cards+'</div><div id="audio-empty" class="u-empty" hidden aria-live="polite"><p>'+esc(t.empty)+'</p><button type="button" class="btn btn--secondary" id="audio-reset-filters">'+esc(t.reset)+'</button></div></section>'+
    audioLandingLinks(lang,base)+
    '<div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(t.privacy)+'</p></div>'+
    '<section class="u-faq home-faq" aria-labelledby="home-faq-title">'+faqBody(t.faq,faq[lang],'home-faq-title')+'</section></div>';
}
function audioWorkspaceShell(lang: Lang, base: string, tool: AudioRoute, title: string, description: string, content: string) {
  const t=copy[lang],home=base+(lang==='en'?'en/':'');
  return workspaceHeading(title,t.backToCatalog,home,{description})+
    '<div class="container audio-workspace" data-audio-tool="'+tool+'">'+
    '<section class="audio-converter-panel" aria-labelledby="audio-file-heading">'+content+'</section>'+
    '<div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(t.privacy)+'</p></div></div>';
}
function pickerName(lang:Lang,kind:'file'|'files'|'cover'='file'){
  const names=lang==='ru'?{file:'Выбрать файл',files:'Выбрать файлы',cover:'Выбрать обложку'}:{file:'Choose file',files:'Choose files',cover:'Choose cover'};
  return names[kind];
}
function dropHint(lang:Lang,multiple=false){
  return lang==='ru'?(multiple?'Перетащите файлы сюда':'Перетащите файл сюда'):(multiple?'Drop files here':'Drop a file here');
}
function compressionCopy(lang: Lang) {
  return lang==='ru'?{title:'Сжатие аудио',description:'Уменьшите размер записи в формате MP3 или Ogg Opus. Результат зависит от кодека браузера и содержания записи.',bitrate:'Битрейт',target:'Целевой размер, КиБ (необязательно)',hint:'При заданном размере битрейт подбирается приблизительно; фактический размер проверяется после обработки.',run:'Сжать аудио'}:{title:'Compress audio',description:'Reduce recording size in MP3 or Ogg Opus. Results depend on browser codec support and audio content.',bitrate:'Bitrate',target:'Target size, KiB (optional)',hint:'If a target is specified, bitrate is estimated; actual size is checked after processing.',run:'Compress audio'};
}
function silenceCopy(lang:Lang){
  return lang==='ru'?{title:'Удаление тишины',description:'Сократите длинные тихие паузы, сохранив короткие паузы и примерно 50 мс по краям длинных.',threshold:'Порог тишины (dBFS)',duration:'Минимальная пауза (сек.)',run:'Удалить тишину'}:{title:'Remove silence',description:'Shorten long quiet pauses while retaining short pauses and about 50 ms at each edge of longer ones.',threshold:'Silence threshold (dBFS)',duration:'Minimum pause (sec.)',run:'Remove silence'};
}
function denoiseCopy(lang:Lang){
  return lang==='ru'?{title:'Шумоподавление речи',description:'Уменьшите фоновый шум в голосовой записи. Входной файл должен иметь частоту 48 кГц; RNNoise обрабатывает речь локально, а результат зависит от характера шума.',strength:'Сила шумоподавления (%)',run:'Убрать шум'}:{title:'Speech denoising',description:'Reduce background noise in a voice recording. The input file must use a 48 kHz sample rate; RNNoise processes speech locally, and results depend on the noise.',strength:'Noise reduction strength (%)',run:'Reduce noise'};
}
function equalizerCopy(lang:Lang){
  return lang==='ru'?{title:'Эквалайзер аудио',description:'Настройте пять частотных полос или выберите готовый пресет. Скачайте результат в WAV.',preset:'Пресет',flat:'Ровный',bass:'Усиление басов',voice:'Чёткая речь',treble:'Высокие частоты',run:'Применить эквалайзер'}:{title:'Audio equalizer',description:'Adjust five frequency bands or select a preset. Download the result as WAV.',preset:'Preset',flat:'Flat',bass:'Bass boost',voice:'Clear speech',treble:'Treble boost',run:'Apply equalizer'};
}
function pitchCopy(lang:Lang){
  return lang==='ru'?{title:'Изменение тональности',description:'Повысьте или понизьте высоту тона, сохраняя длительность записи. Скачайте результат в WAV.',label:'Изменение тона (полутона)',run:'Изменить тональность'}:{title:'Change audio pitch',description:'Raise or lower the pitch while preserving the recording duration. Download the result as WAV.',label:'Pitch shift (semitones)',run:'Change pitch'};
}
function extractCopy(lang:Lang){
  return lang==='ru'?{title:'Извлечение аудио из видео',description:'Сохраните основную звуковую дорожку из видео в MP3, WAV, FLAC, M4A или Ogg Opus (в зависимости от поддержки браузера).',file:'Выберите видеофайл',hint:'До 128 МБ · MP4, MOV, WebM, MKV — в зависимости от аудиокодека',run:'Извлечь аудио'}:{title:'Extract audio from video',description:'Save the primary audio track from a video as MP3, WAV, FLAC, M4A or Ogg Opus (depending on browser codec support).',file:'Choose a video file',hint:'Up to 128 MB · MP4, MOV, WebM, MKV — depending on the audio codec',run:'Extract audio'};
}
function metadataCopy(lang:Lang){
  return lang==='ru'?{title:'Метаданные MP3',description:'Измените теги и обложку MP3 без перекодирования звука.',heading:'Выберите MP3',hint:'До 128 МБ · ID3v2.3 / ID3v2.4',labels:['Название','Исполнитель','Альбом','Год','Номер трека','Жанр'],cover:'Обложка JPG или PNG (до 5 МБ)',remove:'Удалить обложку',alt:'Обложка записи',legacy:'При изменении тегов устаревшие ID3v1 удаляются; поддерживаемые поля переносятся в ID3v2.',run:'Сохранить теги'}:{title:'MP3 metadata',description:'Edit MP3 tags and cover art without re-encoding audio.',heading:'Choose MP3',hint:'Up to 128 MB · ID3v2.3 / ID3v2.4',labels:['Title','Artist','Album','Year','Track number','Genre'],cover:'JPG or PNG cover (up to 5 MB)',remove:'Remove cover',alt:'Recording cover',legacy:'When tags are edited, legacy ID3v1 is removed; supported fields are transferred to ID3v2.',run:'Save tags'};
}
export function audioMetadataContent(lang:Lang,base:string){
  const t=copy[lang],m=metadataCopy(lang);
  return audioWorkspaceShell(lang,base,'metadata',m.title,m.description,
    '<h2 id="audio-file-heading">'+esc(m.heading)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span>'+dropHint(lang)+'</span><small>'+esc(m.hint)+'</small><input type="file" id="audio-file" aria-label="'+pickerName(lang)+'" accept=".mp3,audio/mpeg"></label>'+
    '<div id="audio-metadata-fields" class="audio-trim-controls" hidden><p id="audio-metadata-source"></p><div class="audio-metadata-grid">'+['title','artist','album','year','track','genre'].map((k,i)=>'<label for="audio-meta-'+k+'">'+esc(m.labels[i])+'<input type="text" id="audio-meta-'+k+'" maxlength="1024"></label>').join('')+'</div>'+
    '<label class="audio-file-picker" for="audio-cover-file"><span>'+esc(m.cover)+'</span><input type="file" id="audio-cover-file" aria-label="'+pickerName(lang,'cover')+'" accept="image/jpeg,image/png" disabled></label>'+
    '<img class="audio-cover-preview" id="audio-cover-preview" alt="'+esc(m.alt)+'" hidden><p id="audio-cover-note"></p>'+
    '<button type="button" class="btn btn--secondary" id="audio-cover-remove" disabled>'+esc(m.remove)+'</button><p id="audio-legacy-note" hidden>'+esc(m.legacy)+'</p></div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-metadata-run" disabled>'+esc(m.run)+'</button></div><p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-metadata-result" class="audio-result" aria-labelledby="audio-result-heading" hidden><h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-result-details"></p><audio id="audio-metadata-preview" controls preload="metadata"></audio><button type="button" class="btn btn--primary" id="audio-metadata-download">'+esc(t.download)+'</button></section>');
}
function recordCopy(lang:Lang){
  return lang==='ru'?{title:'Диктофон',description:'Запишите звук с микрофона, прослушайте и скачайте запись.',heading:'Запись звука',hint:'До 10 минут. Формат WebM, Ogg или M4A зависит от браузера.',start:'Записать',pause:'Пауза',stop:'Остановить',time:'Длительность записи'}:{title:'Voice recorder',description:'Record microphone audio, listen and download your recording.',heading:'Record audio',hint:'Up to 10 minutes. WebM, Ogg or M4A depending on your browser.',start:'Record',pause:'Pause',stop:'Stop',time:'Recording duration'};
}
export function audioRecorderContent(lang:Lang,base:string){
  const t=copy[lang],r=recordCopy(lang);
  return audioWorkspaceShell(lang,base,'record',r.title,r.description,
    '<h2 id="audio-file-heading">'+esc(r.heading)+'</h2>'+
    '<div class="audio-trim-controls"><p class="audio-record-clock" id="audio-record-time" aria-label="'+esc(r.time)+'" aria-live="off">00:00</p><p>'+esc(r.hint)+'</p></div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-record-start" disabled>'+esc(r.start)+'</button><button type="button" class="btn btn--secondary" id="audio-record-pause" disabled>'+esc(r.pause)+'</button><button type="button" class="btn btn--secondary" id="audio-record-stop" disabled>'+esc(r.stop)+'</button></div>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-record-result" class="audio-result" aria-labelledby="audio-result-heading" hidden><h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-result-details"></p><audio id="audio-record-preview" controls preload="metadata"></audio><button type="button" class="btn btn--primary" id="audio-record-download">'+esc(t.download)+'</button></section>');
}
function reverseCopy(lang:Lang){
  return lang==='ru'?{title:'Обратное воспроизведение',description:'Разверните аудиозапись от конца к началу с сохранением каналов и длительности.',hint:'До 60 секунд · WAV · 44,1 или 48 кГц · Моно и стерео',run:'Развернуть аудио'}:{title:'Reverse audio',description:'Reverse the recording while preserving its channels and duration.',hint:'Up to 60 seconds · WAV · 44.1 or 48 kHz · Mono and stereo',run:'Reverse audio'};
}
export function audioConverterContent(lang: Lang, base: string, compress=false, silence=false, denoise=false, equalizer=false, pitch=false, extract=false, reverse=false, landing?:AudioLanding) {
  const t=copy[lang], s=compressionCopy(lang), q=silenceCopy(lang), d=denoiseCopy(lang), e=equalizerCopy(lang), p=pitchCopy(lang), x=extractCopy(lang), v=reverseCopy(lang);
  const output=landing?.output??(extract?'mp3':'wav');
  return audioWorkspaceShell(lang,base,reverse?'reverse':extract?'extract':pitch?'pitch':equalizer?'equalizer':denoise?'denoise':silence?'silence':compress?'compress':'convert',landing?.[lang].title??(reverse?v.title:extract?x.title:pitch?p.title:equalizer?e.title:denoise?d.title:silence?q.title:compress?s.title:t.convertTitle),landing?.[lang].description??(reverse?v.description:extract?x.description:pitch?p.description:equalizer?e.description:denoise?d.description:silence?q.description:compress?s.description:t.convertDescription),
    '<h2 id="audio-file-heading">'+esc(extract?x.file:t.fileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span>'+
    '<span>'+dropHint(lang)+'</span><small>'+esc(extract?x.hint:t.fileHint)+'</small>'+
    '<input id="audio-file" type="file" aria-label="'+pickerName(lang)+'" accept="'+(extract?'video/*,.mp4,.mov,.webm,.mkv,.m4v':'audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac')+'"></label>'+
    '<div id="audio-file-info" class="audio-file-info" hidden><h3>'+esc(t.details)+'</h3><p id="audio-info-name"></p><dl>'+
    '<div><dt>'+esc(t.bytes)+'</dt><dd id="audio-info-size"></dd></div>'+
    '<div><dt>'+esc(t.duration)+'</dt><dd id="audio-info-duration"></dd></div>'+
    '<div><dt>'+esc(t.sampleRate)+'</dt><dd id="audio-info-rate"></dd></div>'+
    '<div><dt>'+esc(t.channels)+'</dt><dd id="audio-info-channels"></dd></div>'+
    '<div><dt>'+esc(t.codec)+'</dt><dd id="audio-info-codec"></dd></div></dl></div>'+
    (reverse?'<p>'+esc(v.hint)+'</p>':pitch?'<div class="audio-trim-controls audio-trim-range"><label for="audio-pitch-value">'+esc(p.label)+'<input id="audio-pitch-value" type="number" min="-12" max="12" step="1" value="0"></label></div>':equalizer?'<div class="audio-trim-controls"><label for="audio-eq-preset">'+esc(e.preset)+'</label><select class="select" id="audio-eq-preset">'+(['flat','bass','voice','treble'] as const).map(p=>'<option value="'+p+'">'+esc(e[p])+'</option>').join('')+'<option value="custom">'+(lang==='ru'?'Свои настройки':'Custom')+'</option></select><div class="audio-trim-range">'+[80,250,1000,4000,12000].map((hz,i)=>'<label for="audio-eq-'+i+'">'+hz+' Hz (dB)<input id="audio-eq-'+i+'" data-eq-band type="number" min="-12" max="12" step="1" value="0"></label>').join('')+'</div></div>':denoise?'<div class="audio-trim-controls audio-trim-range"><label for="audio-denoise-strength">'+esc(d.strength)+'<input id="audio-denoise-strength" type="number" min="0" max="100" step="5" value="75"></label></div>':silence?'<div class="audio-trim-controls"><div class="audio-trim-range"><label for="audio-silence-threshold">'+esc(q.threshold)+'<input id="audio-silence-threshold" type="number" min="-80" max="-15" step="1" value="-40"></label><label for="audio-silence-duration">'+esc(q.duration)+'<input id="audio-silence-duration" type="number" min="0.2" max="5" step="0.1" value="0.5"></label></div></div>':compress?'<div class="audio-trim-controls"><label for="audio-output-format">'+(lang==='ru'?'Формат результата':'Output format')+'</label><select class="select" id="audio-output-format"><option value="opus">OGG · Opus</option><option value="mp3">MP3</option></select><div class="audio-trim-range"><label for="audio-bitrate">'+esc(s.bitrate)+'<select class="select" id="audio-bitrate">'+[32,48,64,96,128,160,192].map(n=>'<option value="'+n+'"'+(n===96?' selected':'')+'>'+n+' kbps</option>').join('')+'</select></label><label for="audio-target-size">'+esc(s.target)+'<input id="audio-target-size" type="number" min="1" max="131072" step="1" aria-describedby="audio-compression-hint"></label></div><p id="audio-compression-hint">'+esc(s.hint)+'</p></div>':'<label for="audio-output-format">'+(lang==='ru'?'Формат результата':'Output format')+'</label><select class="select" id="audio-output-format"><option value="wav">WAV · PCM16</option><option value="flac">FLAC</option><option value="m4a">M4A · AAC · 128 kbps</option><option value="mp3"'+(output==='mp3'?' selected':'')+'>MP3</option><option value="opus">OGG · Opus · 96 kbps</option></select><div id="audio-mp3-quality"'+(output==='mp3'?'':' hidden')+'><label for="audio-mp3-bitrate">'+esc(s.bitrate)+'</label><select class="select" id="audio-mp3-bitrate">'+[32,48,64,96,128,160,192,256,320].map(n=>'<option value="'+n+'"'+(n===128?' selected':'')+'>'+n+' kbps</option>').join('')+'</select></div>')+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-convert-run" disabled>'+esc(reverse?v.run:extract?x.run:pitch?p.run:equalizer?e.run:denoise?d.run:silence?q.run:compress?s.run:t.convert)+'</button>'+
    '<button type="button" class="btn btn--secondary" id="audio-convert-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-result" class="audio-result" aria-labelledby="audio-result-heading" hidden>'+
    '<h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-result-details">'+esc(t.outputReady)+'</p>'+
    '<audio id="audio-preview" controls preload="none"></audio>'+
    '<button type="button" class="btn btn--primary" id="audio-download">'+esc(t.download)+'</button></section>'
    );
}
function ringtoneCopy(lang:Lang){
  return lang==='ru'?{title:'Создание рингтона',description:'Выберите фрагмент музыки или записи и сохраните мелодию звонка в MP3 или M4R.',run:'Создать рингтон',done:'Рингтон готов к скачиванию.',hint:'До 30 секунд · 128 кбит/с. Для iPhone выберите M4R. Установка мелодии выполняется отдельно.'}:{title:'Ringtone maker',description:'Choose a clip from music or a recording and save your ringtone as MP3 or M4R.',run:'Create ringtone',done:'Your ringtone is ready to download.',hint:'Up to 30 seconds · 128 kbps. Choose M4R for iPhone. Installing the ringtone is a separate step.'};
}
export function audioTrimmerContent(lang: Lang, base: string, ringtone=false) {
  const t=copy[lang], r=ringtoneCopy(lang);
  return audioWorkspaceShell(lang,base,ringtone?'ringtone':'trim',ringtone?r.title:t.trimTitle,ringtone?r.description:t.trimDescription,
    '<h2 id="audio-file-heading">'+esc(t.fileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span>'+
    '<span>'+dropHint(lang)+'</span><small>'+esc(t.fileHint)+'</small>'+
    '<input id="audio-file" type="file" aria-label="'+pickerName(lang)+'" accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac"></label>'+
    '<div id="audio-file-info" class="audio-file-info" hidden><h3>'+esc(t.details)+'</h3><p id="audio-info-name"></p><dl>'+
    '<div><dt>'+esc(t.bytes)+'</dt><dd id="audio-info-size"></dd></div>'+
    '<div><dt>'+esc(t.duration)+'</dt><dd id="audio-info-duration"></dd></div>'+
    '<div><dt>'+esc(t.sampleRate)+'</dt><dd id="audio-info-rate"></dd></div>'+
    '<div><dt>'+esc(t.channels)+'</dt><dd id="audio-info-channels"></dd></div>'+
    '<div><dt>'+esc(t.codec)+'</dt><dd id="audio-info-codec"></dd></div></dl></div>'+
    '<div id="audio-trim-controls" class="audio-trim-controls" hidden>'+
    '<h3>'+esc(t.trimSource)+'</h3><audio id="audio-source-preview" controls preload="none"></audio>'+
    '<div class="audio-trim-range">'+
    '<label for="audio-trim-start">'+esc(t.trimStart)+'<input id="audio-trim-start" type="number" min="0" step="0.001" value="0" disabled></label>'+
    '<label for="audio-trim-end">'+esc(t.trimEnd)+'<input id="audio-trim-end" type="number" min="0" step="0.001" disabled></label></div>'+
    '<div class="audio-trim-range"><label for="audio-fade-in">'+esc(lang==='ru'?'Плавное начало, сек.':'Fade in, sec.')+'<input id="audio-fade-in" type="number" min="0" step="0.01" value="0" disabled></label>'+
    '<label for="audio-fade-out">'+esc(lang==='ru'?'Плавное затухание, сек.':'Fade out, sec.')+'<input id="audio-fade-out" type="number" min="0" step="0.01" value="0" disabled></label></div>'+
    (ringtone?'<label for="audio-ringtone-format">'+(lang==='ru'?'Формат результата':'Output format')+'</label><select class="select" id="audio-ringtone-format" disabled><option value="mp3">MP3</option><option value="m4r">M4R · iPhone</option></select><p>'+esc(r.hint)+'</p>':'')+
    '<p id="audio-trim-range-error" class="audio-range-hint" role="status" aria-live="polite"></p></div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-trim-run" disabled>'+esc(ringtone?r.run:t.trimRun)+'</button>'+
    '<button type="button" class="btn btn--secondary" id="audio-trim-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-trim-result" class="audio-result" aria-labelledby="audio-result-heading" hidden>'+
    '<h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-result-details">'+esc(ringtone?r.done:t.trimDone)+'</p>'+
    '<audio id="audio-trim-preview" controls preload="none"></audio>'+
    '<button type="button" class="btn btn--primary" id="audio-trim-download">'+esc(t.download)+'</button></section>'
    );
}

function splitCopy(lang: Lang) {
  return lang==='ru'?{title:'Разделение аудио',description:'Разделите запись по длительности или количеству частей. Скачайте WAV-файлы отдельно или одним ZIP-архивом.',mode:'Способ разделения',count:'По количеству частей',duration:'По длительности (секунды)',value:'Количество или длительность',run:'Разделить аудио',zip:'Скачать все (ZIP)'}:{title:'Split audio',description:'Split a recording by duration or number of parts. Download WAV files individually or as a ZIP archive.',mode:'Split mode',count:'By number of parts',duration:'By duration (seconds)',value:'Count or duration',run:'Split audio',zip:'Download all (ZIP)'};
}
export function audioSplitterContent(lang: Lang, base: string) {
  const t=copy[lang], s=splitCopy(lang);
  return audioWorkspaceShell(lang,base,'split',s.title,s.description,
    '<h2 id="audio-file-heading">'+esc(t.fileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span><span>'+dropHint(lang)+'</span><small>'+esc(t.fileHint)+'</small><input id="audio-file" type="file" aria-label="'+pickerName(lang)+'" accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac"></label>'+
    '<div class="audio-trim-controls" id="audio-split-controls" hidden><audio id="audio-split-source" controls preload="none"></audio><p id="audio-split-info"></p>'+
    '<div class="audio-trim-range"><label for="audio-split-mode">'+esc(s.mode)+'<select id="audio-split-mode" class="select"><option value="count">'+esc(s.count)+'</option><option value="duration">'+esc(s.duration)+'</option></select></label>'+
    '<label for="audio-split-value">'+esc(s.value)+'<input id="audio-split-value" type="number" min="2" max="20" step="1" value="2"></label></div><p id="audio-split-hint" class="audio-range-hint" role="status"></p></div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-split-run" disabled>'+esc(s.run)+'</button><button type="button" class="btn btn--secondary" id="audio-split-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress><p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-split-result" class="audio-result" aria-labelledby="audio-result-heading" hidden><h2 id="audio-result-heading">'+esc(t.output)+'</h2><ol class="audio-merge-list" id="audio-split-list"></ol><div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-split-zip">'+esc(s.zip)+'</button></div></section>');
}

export function audioMergerContent(lang: Lang, base: string) {
  const t=copy[lang];
  return audioWorkspaceShell(lang,base,'merge',t.mergeTitle,t.mergeDescription,
    '<h2 id="audio-file-heading">'+esc(t.mergeFileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-files"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span>'+
    '<span>'+dropHint(lang,true)+'</span><small>'+esc(t.mergeFileHint)+'</small>'+
    '<input id="audio-files" type="file" aria-label="'+pickerName(lang,'files')+'" multiple accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac"></label>'+
    '<section id="audio-merge-controls" class="audio-merge-controls" hidden>'+
    '<h3>'+esc(t.mergeOrder)+'</h3><ol id="audio-merge-list" class="audio-merge-list" aria-live="polite"></ol>'+
    '<p id="audio-merge-summary" class="audio-merge-summary"></p></section>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-merge-run" disabled>'+esc(t.mergeRun)+'</button>'+
    '<button type="button" class="btn btn--secondary" id="audio-merge-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-merge-result" class="audio-result" aria-labelledby="audio-result-heading" hidden>'+
    '<h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-result-details">'+esc(t.mergeOutput)+'</p>'+
    '<audio id="audio-merge-preview" controls preload="none"></audio>'+
    '<button type="button" class="btn btn--primary" id="audio-merge-download">'+esc(t.download)+'</button></section>'
    );
}

export function audioVolumeContent(lang: Lang, base: string) {
  const t=copy[lang];
  return audioWorkspaceShell(lang,base,'volume',t.volumeTitle,t.volumeDescription,
    '<h2 id="audio-file-heading">'+esc(t.fileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span>'+
    '<span>'+dropHint(lang)+'</span><small>'+esc(t.fileHint)+'</small>'+
    '<input id="audio-file" type="file" aria-label="'+pickerName(lang)+'" accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac"></label>'+
    '<div id="audio-file-info" class="audio-file-info" hidden><h3>'+esc(t.details)+'</h3><p id="audio-info-name"></p><dl>'+
    '<div><dt>'+esc(t.bytes)+'</dt><dd id="audio-info-size"></dd></div>'+
    '<div><dt>'+esc(t.duration)+'</dt><dd id="audio-info-duration"></dd></div>'+
    '<div><dt>'+esc(t.sampleRate)+'</dt><dd id="audio-info-rate"></dd></div>'+
    '<div><dt>'+esc(t.channels)+'</dt><dd id="audio-info-channels"></dd></div>'+
    '<div><dt>'+esc(t.codec)+'</dt><dd id="audio-info-codec"></dd></div></dl></div>'+
    '<div id="audio-volume-controls" class="audio-volume-controls" hidden>'+
    '<h3>'+esc(t.volumeGain)+'</h3><audio id="audio-volume-source-preview" controls preload="none"></audio>'+
    '<fieldset class="audio-volume-modes"><legend>'+esc(t.volumeGain)+'</legend>'+
    '<label><input id="audio-volume-mode-gain" type="radio" name="audio-volume-mode" value="gain" checked> '+esc(t.volumeModeGain)+'</label>'+
    '<label><input id="audio-volume-mode-normalize" type="radio" name="audio-volume-mode" value="normalize"> '+esc(t.volumeModeNormalize)+'</label></fieldset>'+
    '<div id="audio-volume-gain-control" class="audio-volume-setting"><label for="audio-volume-gain">'+esc(t.volumeGainValue)+' <output id="audio-volume-gain-value" for="audio-volume-gain">0 dB</output></label>'+
    '<input id="audio-volume-gain" type="range" min="-24" max="24" step="0.5" value="0"><p>'+esc(t.volumeGainHelp)+'</p></div>'+
    '<div id="audio-volume-target-control" class="audio-volume-setting" hidden><label for="audio-volume-target">'+esc(t.volumeTarget)+'</label>'+
    '<input id="audio-volume-target" type="number" min="-12" max="-0.1" step="0.1" value="-1"><p>'+esc(t.volumeTargetHelp)+'</p></div>'+
    '<label class="audio-volume-protect"><input id="audio-volume-protect" type="checkbox" checked> <span><strong>'+esc(t.volumeProtect)+'</strong><small>'+esc(t.volumeProtectHelp)+'</small></span></label>'+
    '</div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-volume-run" disabled>'+esc(t.volumeRun)+'</button>'+
    '<button type="button" class="btn btn--secondary" id="audio-volume-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-volume-result" class="audio-result" aria-labelledby="audio-result-heading" hidden>'+
    '<h2 id="audio-result-heading">'+esc(t.output)+'</h2><p id="audio-volume-result-details">'+esc(t.volumeDone)+'</p>'+
    '<audio id="audio-volume-preview" controls preload="none"></audio>'+
    '<button type="button" class="btn btn--primary" id="audio-volume-download">'+esc(t.download)+'</button></section>'
    );
}

export function audioSpeedContent(lang: Lang, base: string) {
  const t=copy[lang];
  const presets=['0.5','0.75','1','1.25','1.5','2'];
  return audioWorkspaceShell(lang,base,'speed',t.speedTitle,t.speedDescription,
    '<h2 id="audio-file-heading">'+esc(t.fileLabel)+'</h2>'+
    '<label class="audio-file-picker" for="audio-file"><span class="audio-file-picker__icon">'+icon('upload',24)+'</span>'+
    '<span>'+dropHint(lang)+'</span><small>'+esc(t.fileHint)+'</small>'+
    '<input id="audio-file" type="file" aria-label="'+pickerName(lang)+'" accept="audio/*,.wav,.mp3,.flac,.ogg,.opus,.m4a,.aac"></label>'+
    '<div id="audio-file-info" class="audio-file-info" hidden><h3>'+esc(t.details)+'</h3><p id="audio-info-name"></p><dl>'+
    '<div><dt>'+esc(t.bytes)+'</dt><dd id="audio-info-size"></dd></div>'+
    '<div><dt>'+esc(t.duration)+'</dt><dd id="audio-info-duration"></dd></div>'+
    '<div><dt>'+esc(t.sampleRate)+'</dt><dd id="audio-info-rate"></dd></div>'+
    '<div><dt>'+esc(t.channels)+'</dt><dd id="audio-info-channels"></dd></div>'+
    '<div><dt>'+esc(t.codec)+'</dt><dd id="audio-info-codec"></dd></div></dl></div>'+
    '<div class="audio-speed-controls">'+
    '<h3>'+esc(t.speedValue)+'</h3><audio id="audio-speed-source-preview" controls preload="none"></audio>'+
    '<div class="audio-speed-value-row"><label for="audio-speed-value">'+esc(t.speedValue)+'</label><output id="audio-speed-label" for="audio-speed-value">1×</output></div>'+
    '<input id="audio-speed-value" type="range" min="0.5" max="2" step="0.05" value="1" aria-describedby="audio-speed-help">'+
    '<div class="audio-speed-presets">'+presets.map(value=>'<button type="button" class="btn btn--secondary" data-speed-preset="'+value+'" aria-pressed="'+(value==='1')+'">'+value+'×</button>').join('')+'</div>'+
    '<p id="audio-speed-help">'+esc(t.speedHelp)+'</p>'+
    '<p class="audio-speed-pitch" id="audio-speed-pitch-preservation">'+esc(t.speedPitch)+'</p>'+
    '<p class="audio-speed-estimate">'+esc(t.speedEstimate)+': <strong id="audio-speed-estimate">—</strong></p>'+
    '</div>'+
    '<div class="audio-converter-actions"><button type="button" class="btn btn--primary" id="audio-speed-run" disabled>'+esc(t.speedRun)+'</button>'+
    '<button type="button" class="btn btn--secondary" id="audio-speed-cancel" hidden>'+esc(t.cancel)+'</button></div>'+
    '<progress id="audio-progress" aria-label="'+(lang==='ru'?'Ход обработки':'Processing progress')+'" max="100" value="0" hidden></progress>'+
    '<p id="audio-status" class="audio-status" role="status" aria-live="polite"></p>'+
    '<section id="audio-speed-result" class="audio-result" aria-labelledby="audio-speed-result-heading" hidden>'+
    '<h2 id="audio-speed-result-heading">'+esc(t.output)+'</h2><p id="audio-speed-result-details">'+esc(t.speedDone)+'</p>'+
    '<audio id="audio-speed-preview" controls preload="none"></audio>'+
    '<button type="button" class="btn btn--primary" id="audio-speed-download">'+esc(t.download)+'</button></section>'
    );
}
export function renderAudioHtml(
  template: string, lang: Lang, base: string, missing=false, tool?: AudioRoute,
  production=false, siteOrigin?: string, landing?:AudioLanding,
) {
  const t=copy[lang];
  if(landing&&tool!==landing.tool)throw new Error('Audio landing must use its configured tool');
  const slug=landing?.slug??tool;
  const title=missing?t.missing:landing?landing[lang].title:tool==='convert'?t.convertTitle:tool==='compress'?compressionCopy(lang).title:tool==='silence'?silenceCopy(lang).title:tool==='denoise'?denoiseCopy(lang).title:tool==='equalizer'?equalizerCopy(lang).title:tool==='metadata'?metadataCopy(lang).title:tool==='record'?recordCopy(lang).title:tool==='reverse'?reverseCopy(lang).title:tool==='pitch'?pitchCopy(lang).title:tool==='extract'?extractCopy(lang).title:tool==='ringtone'?ringtoneCopy(lang).title:tool==='trim'?t.trimTitle:tool==='split'?splitCopy(lang).title:tool==='merge'?t.mergeTitle:tool==='volume'?t.volumeTitle:tool==='speed'?t.speedTitle:t.title;
  const description=missing?t.description:landing?landing[lang].description:tool==='convert'?t.convertDescription:tool==='compress'?compressionCopy(lang).description:tool==='silence'?silenceCopy(lang).description:tool==='denoise'?denoiseCopy(lang).description:tool==='equalizer'?equalizerCopy(lang).description:tool==='metadata'?metadataCopy(lang).description:tool==='record'?recordCopy(lang).description:tool==='reverse'?reverseCopy(lang).description:tool==='pitch'?pitchCopy(lang).description:tool==='extract'?extractCopy(lang).description:tool==='ringtone'?ringtoneCopy(lang).description:tool==='trim'?t.trimDescription:tool==='split'?splitCopy(lang).description:tool==='merge'?t.mergeDescription:tool==='volume'?t.volumeDescription:tool==='speed'?t.speedDescription:t.description;
  if(production&&!siteOrigin)throw new Error('Production AUDIO pages require SITE_ORIGIN');
  const root=siteOrigin?.replace(/\/$/,'')??'';
  const route=(lang==='en'?'/en/':'/')+(slug?slug+'/':'');
  const canonical=root+base.slice(0,-1)+route;
  const robots=production&&!missing?'index,follow':'noindex,nofollow';
  const schema=production&&!missing?[
    {
      '@context':'https://schema.org',
      '@type':'WebApplication',
      name:(tool?title:'GOLDLEXX AUDIO TOOLS')+' — GOLDLEXX',
      url:canonical,
      inLanguage:lang,
      applicationCategory:'MultimediaApplication',
      operatingSystem:'Any',
      isAccessibleForFree:true,
      offers:{'@type':'Offer',price:'0'},
      description,
    },
    ...(tool?[{
      '@context':'https://schema.org',
      '@type':'BreadcrumbList',
      itemListElement:[
        {'@type':'ListItem',position:1,name:lang==='en'?'Audio tools':'Аудиоинструменты',item:root+base.slice(0,-1)+(lang==='en'?'/en/':'/')},
        {'@type':'ListItem',position:2,name:title,item:canonical},
      ],
    }]:[{
      '@context':'https://schema.org',
      '@type':'WebSite',
      name:'GOLDLEXX AUDIO TOOLS',
      url:canonical,
      inLanguage:lang,
    }]),
  ]:[];
  const head='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\''+((tool==='denoise'||tool==='convert'||tool==='compress'||tool==='extract'||tool==='ringtone')?" 'wasm-unsafe-eval'":'')+'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' blob: data:; font-src \'self\'; connect-src \'self\'; media-src \'self\' blob:; worker-src \'self\'; child-src \'self\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="referrer" content="no-referrer"><meta name="robots" content="'+robots+'"><title>'+esc(title)+' — GOLDLEXX AUDIO</title>'+
    '<meta name="description" content="'+esc(description)+'">'+
    (production&&!missing?
      '<link rel="canonical" href="'+esc(canonical)+'">'+
      '<link rel="alternate" hreflang="ru" href="'+esc(root+base.slice(0,-1)+'/'+(slug?slug+'/':''))+'">'+
      '<link rel="alternate" hreflang="en" href="'+esc(root+base.slice(0,-1)+'/en/'+(slug?slug+'/':''))+'">'+
      '<link rel="alternate" hreflang="x-default" href="'+esc(root+base.slice(0,-1)+'/'+(slug?slug+'/':''))+'">'+
      '<meta property="og:type" content="website"><meta property="og:site_name" content="GOLDLEXX AUDIO TOOLS">'+
      '<meta property="og:locale" content="'+(lang==='ru'?'ru_RU':'en_US')+'">'+
      '<meta property="og:title" content="'+esc(title)+' — GOLDLEXX AUDIO">'+
      '<meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'">'+
      '<meta name="twitter:card" content="summary"><meta name="twitter:title" content="'+esc(title)+' — GOLDLEXX AUDIO">'+
      '<meta name="twitter:description" content="'+esc(description)+'">'+
      '<script type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>'
      :'');
  const content = missing
    ? '<div class="container ws-body"><h1>'+esc(t.missing)+'</h1><a class="btn btn--primary" href="'+esc(base+(lang==='en'?'en/':''))+'">'+esc(t.back)+'</a></div>'
    : tool==='convert' || tool==='compress' || tool==='silence' || tool==='denoise' || tool==='equalizer' || tool==='pitch' || tool==='extract' || tool==='reverse' ? audioConverterContent(lang,base,tool==='compress',tool==='silence',tool==='denoise',tool==='equalizer',tool==='pitch',tool==='extract',tool==='reverse',landing) : (tool==='trim'||tool==='ringtone') ? audioTrimmerContent(lang,base,tool==='ringtone') : tool==='split' ? audioSplitterContent(lang,base) : tool==='merge' ? audioMergerContent(lang,base) : tool==='volume' ? audioVolumeContent(lang,base) : tool==='speed' ? audioSpeedContent(lang,base) : tool==='record' ? audioRecorderContent(lang,base) : tool==='metadata' ? audioMetadataContent(lang,base) : audioCatalogContent(lang,base);
  return template.replace(/<html lang="[^"]*"/, '<html lang="'+lang+'"')
    .replace('<!--AUDIO_HEAD-->',()=>head)
    .replace('<!--AUDIO_SKIP-->',()=>esc(t.skip))
    .replace('<div id="shared-header-slot"></div>',()=>renderHeader(lang,base,'audio',slug))
    .replace('<div id="shared-footer-slot"></div>',()=>renderFooter(lang,base,true,'audio'))
    .replace('<!--AUDIO_CONTENT-->',()=>content);
}
export function bindAudioCatalog() {
  const catalog=document.getElementById('audio-catalog');
  if(!catalog)return;
  const tabs=catalog.querySelector<HTMLElement>('#audio-categories')!;
  const cards=[...catalog.querySelectorAll<HTMLElement>('[data-audio-category]')];
  const empty=catalog.querySelector<HTMLElement>('#audio-empty')!;
  const reset=catalog.querySelector<HTMLButtonElement>('#audio-reset-filters')!;
  let category='all';
  function update(){
    let count=0;
    for(const card of cards){
      const matches=category==='all'||category===card.dataset.audioCategory;
      card.hidden=!matches;if(matches)count++;
    }
    empty.hidden=count>0;
    tabs.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cat===category)));
  }
  tabs.addEventListener('click',event=>{
    const button=(event.target as Element).closest<HTMLButtonElement>('button[data-cat]');
    if(!button?.dataset.cat)return;
    category=button.dataset.cat;update();
  });
  reset.addEventListener('click',()=>{
    category='all';update();tabs.querySelector<HTMLButtonElement>('[data-cat="all"]')?.focus();
  });
  update();
}

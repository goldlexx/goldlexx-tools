import type { Lang } from '../i18n.ts';

export const videoTools = [
  {
    id: 'video-inspector',
    route: 'inspector',
    icon: 'video',
    category: 'inspect',
    ru: ['Информация о видео', 'Узнайте контейнер, кодеки, разрешение, частоту кадров и аудиодорожки.', 'MP4 · MOV · MKV · WebM · TS'],
    en: ['Video inspector', 'Inspect the container, codecs, resolution, frame rate and audio tracks.', 'MP4 · MOV · MKV · WebM · TS'],
  },
  {
    id: 'video-converter',
    route: 'converter',
    icon: 'refresh-cw',
    category: 'convert',
    ru: ['Конвертер видео', 'Преобразуйте видео в MP4 или WebM прямо в браузере, без отправки файла на сервер.', 'MP4 · WebM · H.264 · VP9'],
    en: ['Video converter', 'Convert videos to MP4 or WebM in your browser without uploading files to a server.', 'MP4 · WebM · H.264 · VP9'],
  },
  {
    id: 'video-compressor',
    route: 'compressor',
    icon: 'compress',
    category: 'edit',
    ru: ['Сжатие видео', 'Уменьшайте размер видео, выбирая качество, и сравнивайте объём до и после.', 'MP4 · WebM · 3 уровня качества'],
    en: ['Video compressor', 'Reduce video size with quality presets and compare input and output sizes.', 'MP4 · WebM · 3 quality levels'],
  },
  {
    id: 'video-trimmer',
    route: 'trimmer',
    icon: 'audio-trim',
    category: 'edit',
    ru: ['Обрезка видео', 'Оставьте нужный фрагмент видео по времени начала и конца.', 'MP4 · WebM · По времени'],
    en: ['Video trimmer', 'Keep the desired section of a video by selecting start and end times.', 'MP4 · WebM · Time range'],
  },
  {
    id: 'video-cropper',
    route: 'cropper',
    icon: 'compress',
    category: 'edit',
    ru: ['Кадрирование видео', 'Выберите область кадра и удалите лишнее по краям.', 'MP4 · WebM · По пикселям'],
    en: ['Video cropper', 'Keep a selected image area and remove unwanted edges.', 'MP4 · WebM · Pixel crop'],
  },
  {
    id: 'video-resizer',
    route: 'resizer',
    icon: 'resize',
    category: 'edit',
    ru: ['Изменение разрешения видео', 'Укажите ширину и высоту видео и способ вписывания изображения.', 'MP4 · WebM · До 4K'],
    en: ['Video resizer', 'Set the output width, height and image fitting method.', 'MP4 · WebM · Up to 4K'],
  },
  {
    id: 'video-rotator',
    route: 'rotator',
    icon: 'video',
    category: 'edit',
    ru: ['Поворот и отражение видео', 'Поверните видео на 90, 180 или 270 градусов и отразите по горизонтали или вертикали.', 'MP4 · WebM · Поворот и отражение'],
    en: ['Rotate and flip video', 'Rotate videos by 90, 180 or 270 degrees and mirror horizontally or vertically.', 'MP4 · WebM · Rotate and flip'],
  },
  {
    id: 'video-muter',
    route: 'mute',
    icon: 'video',
    category: 'edit',
    ru: ['Удаление звука из видео', 'Удалите все аудиодорожки из видео, сохранив изображение.', 'MP4 · WebM · Без звука'],
    en: ['Remove audio from video', 'Remove all audio tracks from a video while keeping the picture.', 'MP4 · WebM · No audio'],
  },
  {
    id: 'video-frames',
    route: 'frames',
    icon: 'video',
    category: 'edit',
    ru: ['Извлечение кадров из видео', 'Сохраните отдельный кадр видео как изображение PNG или JPEG.', 'PNG · JPEG · По времени'],
    en: ['Extract frames from video', 'Save an individual video frame as a PNG or JPEG image.', 'PNG · JPEG · Timestamp'],
  },
  {
    id: 'video-gif',
    route: 'video-to-gif',
    icon: 'video',
    category: 'convert',
    ru: ['Видео в GIF', 'Создайте анимированный GIF из фрагмента видео, выбрав размер и частоту кадров.', 'GIF · До 10 секунд'],
    en: ['Video to GIF', 'Create an animated GIF from a video clip with adjustable size and frame rate.', 'GIF · Up to 10 seconds'],
  },
  {
    id: 'gif-video',
    route: 'gif-to-video',
    icon: 'video',
    category: 'convert',
    ru: ['GIF в видео', 'Преобразуйте GIF-анимацию в MP4 или WebM, сохранив её длительность.', 'MP4 · WebM · Без звука'],
    en: ['GIF to video', 'Convert GIF animations to MP4 or WebM, preserving their duration.', 'MP4 · WebM · No audio'],
  },
  {
    id: 'video-reverse',
    route: 'reverse',
    icon: 'video',
    category: 'edit',
    ru: ['Реверс видео', 'Воспроизведите видео задом наперёд и сохраните в MP4 или WebM без звука.', 'MP4 · WebM · До 30 секунд'],
    en: ['Reverse video', 'Play video backwards and save it as a silent MP4 or WebM.', 'MP4 · WebM · Up to 30 seconds'],
  },
  {
    id: 'video-slideshow',
    route: 'photo-to-video',
    icon: 'video',
    category: 'convert',
    ru: ['Видео из фотографий', 'Создайте слайд-шоу из фотографий, выберите порядок, длительность и формат кадра.', 'MP4 · WebM · 16:9 / 9:16 / 1:1'],
    en: ['Photo to video', 'Create a slideshow from photos with custom order, slide duration and aspect ratio.', 'MP4 · WebM · 16:9 / 9:16 / 1:1'],
  },
  {
    id: 'video-loop',
    route: 'loop',
    icon: 'video',
    category: 'edit',
    ru: ['Зацикливание видео', 'Повторите видео несколько раз и сохраните один файл со звуком.', 'MP4 · WebM · 2–10 повторов'],
    en: ['Loop video', 'Repeat a video several times and save a single file with its audio.', 'MP4 · WebM · 2–10 repetitions'],
  },
  {
    id: 'video-merge',
    route: 'merge',
    icon: 'video',
    category: 'edit',
    ru: ['Объединение видео', 'Соедините несколько видео в один файл, измените порядок клипов и сохраните звук.', 'MP4 · WebM · До 10 клипов'],
    en: ['Merge videos', 'Join multiple videos into one file, reorder clips and preserve audio.', 'MP4 · WebM · Up to 10 clips'],
  },
  {
    id: 'video-speed',
    route: 'speed',
    icon: 'video',
    category: 'edit',
    ru: ['Изменение скорости видео', 'Ускорьте или замедлите видео с синхронным звуком или без него.', 'MP4 · WebM · 0,25×–4×'],
    en: ['Change video speed', 'Speed up or slow down a video with synchronized audio or without sound.', 'MP4 · WebM · 0.25×–4×'],
  },
  {
    id: 'video-sound',
    route: 'add-audio',
    icon: 'video',
    category: 'edit',
    ru: ['Добавление звука к видео', 'Замените исходный звук или добавьте музыку, настройте громкость дорожек.', 'MP4 · WebM · Замена и микширование'],
    en: ['Add audio to video', 'Replace the original sound or mix in music with adjustable track volumes.', 'MP4 · WebM · Replace or mix'],
  },
  {
    id: 'video-split',
    route: 'split',
    icon: 'audio-trim',
    category: 'edit',
    ru: ['Разделение видео', 'Разделите видео на равные части, по длительности или по выбранным отметкам.', 'MP4 · WebM · 2–10 частей'],
    en: ['Split video', 'Split a video into equal parts, by duration or at selected timestamps.', 'MP4 · WebM · 2–10 parts'],
  },
  {
    id: 'video-subtitles', route: 'subtitles', icon: 'video', category: 'edit',
    ru: ['Добавление субтитров', 'Вшейте субтитры SRT или VTT в видео со сдвигом по времени.', 'SRT · VTT · MP4 · WebM'],
    en: ['Add subtitles', 'Burn SRT or VTT subtitles into video with a timing offset.', 'SRT · VTT · MP4 · WebM'],
  },
  {
    id: 'video-watermark', route: 'watermark', icon: 'video', category: 'edit',
    ru: ['Водяной знак на видео', 'Добавьте текст или логотип на все кадры видео.', 'Текст · PNG · JPEG'],
    en: ['Watermark video', 'Add text or a logo to every video frame.', 'Text · PNG · JPEG'],
  },
] as const;

export type VideoToolId = typeof videoTools[number]['id'];
export type VideoRoute = typeof videoTools[number]['route'];

export function videoToolPath(route: VideoRoute, lang: Lang) {
  return (lang === 'en' ? '/en/' : '/') + route + '/';
}

export function videoToolCopy(route: VideoRoute, lang: Lang) {
  return videoTools.find(tool => tool.route === route)![lang];
}

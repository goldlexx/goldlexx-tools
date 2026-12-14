import type { Lang } from '../i18n.ts';

export const audioTools = [
  { id: 'audio-convert', route: 'convert', icon: 'convert', category: 'format',
    ru: ['Конвертер аудио', 'Преобразование аудио в MP3, WAV, FLAC, M4A или Ogg Opus.', 'MP3 · WAV · FLAC · M4A · Opus'],
    en: ['Audio converter', 'Convert audio to MP3, WAV, FLAC, M4A or Ogg Opus.', 'MP3 · WAV · FLAC · M4A · Opus'] },
  { id: 'audio-compress', route: 'compress', icon: 'compress', category: 'format',
    ru: ['Сжатие аудио', 'Уменьшение размера записи в MP3 или Ogg Opus.', 'Битрейт · Целевой размер'],
    en: ['Compress audio', 'Reduce recording size in MP3 or Ogg Opus.', 'Bitrate · Target size'] },
  { id: 'audio-extract', route: 'extract', icon: 'convert', category: 'format',
    ru: ['Извлечение аудио из видео', 'Сохраните звуковую дорожку из видеофайла.', 'MP3 · WAV · FLAC · M4A · Opus'],
    en: ['Extract audio from video', 'Save the audio track from a video file.', 'MP3 · WAV · FLAC · M4A · Opus'] },
  { id: 'audio-trim', route: 'trim', icon: 'audio-trim', category: 'edit',
    ru: ['Обрезка аудио', 'Выбор нужного фрагмента записи.', 'Начало · Конец'],
    en: ['Trim audio', 'Select a section of a recording.', 'Start · End'] },
  { id: 'audio-ringtone', route: 'ringtone', icon: 'audio-trim', category: 'edit',
    ru: ['Создание рингтона', 'Выберите фрагмент для звонка и настройте плавные края.', 'MP3 · M4R · До 30 сек.'],
    en: ['Ringtone maker', 'Choose a ringtone clip and adjust fades.', 'MP3 · M4R · Up to 30 sec'] },
  { id: 'audio-split', route: 'split', icon: 'audio-trim', category: 'edit',
    ru: ['Разделение аудио', 'Разделите запись на несколько файлов.', 'По длительности · По количеству'],
    en: ['Split audio', 'Split a recording into multiple files.', 'By duration · By count'] },
  { id: 'audio-silence', route: 'silence', icon: 'audio-trim', category: 'edit',
    ru: ['Удаление тишины', 'Сократите длинные тихие паузы в записи.', 'Порог · Длительность'],
    en: ['Remove silence', 'Shorten long quiet pauses in a recording.', 'Threshold · Duration'] },
  { id: 'audio-denoise', route: 'denoise', icon: 'audio-volume', category: 'edit',
    ru: ['Шумоподавление речи', 'Уменьшите фоновый шум голосовой записи.', 'RNNoise · 48 кГц'],
    en: ['Speech denoising', 'Reduce background noise in voice recordings.', 'RNNoise · 48 kHz'] },
  { id: 'audio-equalizer', route: 'equalizer', icon: 'audio-volume', category: 'edit',
    ru: ['Эквалайзер аудио', 'Настройте частоты, усилите басы или выделите речь.', '5 полос · Пресеты'],
    en: ['Audio equalizer', 'Adjust frequencies, boost bass or emphasize speech.', '5 bands · Presets'] },
  { id: 'audio-merge', route: 'merge', icon: 'audio-merge', category: 'edit',
    ru: ['Объединение аудио', 'Соединение нескольких записей в одну.', 'Порядок файлов'],
    en: ['Merge audio', 'Combine several recordings into one.', 'File order'] },
  { id: 'audio-volume', route: 'volume', icon: 'audio-volume', category: 'edit',
    ru: ['Громкость аудио', 'Изменение громкости и пиковая нормализация.', 'Усиление · Нормализация'],
    en: ['Audio volume', 'Adjust gain and normalize peak levels.', 'Gain · Peak normalization'] },
  { id: 'audio-metadata', route: 'metadata', icon: 'audio-wave', category: 'edit',
    ru: ['Метаданные MP3', 'Измените название, исполнителя, альбом и обложку.', 'ID3 · Без перекодирования'],
    en: ['MP3 metadata', 'Edit the title, artist, album and cover.', 'ID3 · No re-encoding'] },
  { id: 'audio-record', route: 'record', icon: 'audio-record', category: 'edit',
    ru: ['Диктофон', 'Запишите звук с микрофона и скачайте запись.', 'До 10 мин. · Пауза'],
    en: ['Voice recorder', 'Record microphone audio and download it.', 'Up to 10 min · Pause'] },
  { id: 'audio-reverse', route: 'reverse', icon: 'audio-speed', category: 'edit',
    ru: ['Обратное воспроизведение', 'Разверните запись от конца к началу.', 'WAV · До 60 сек.'],
    en: ['Reverse audio', 'Reverse a recording from end to start.', 'WAV · Up to 60 sec'] },
  { id: 'audio-pitch', route: 'pitch', icon: 'audio-speed', category: 'edit',
    ru: ['Изменение тональности', 'Повысьте или понизьте тон без изменения длительности.', '−12…+12 полутонов'],
    en: ['Change audio pitch', 'Raise or lower pitch without changing duration.', '−12…+12 semitones'] },
  { id: 'audio-speed', route: 'speed', icon: 'audio-speed', category: 'edit',
    ru: ['Скорость аудио', 'Ускорение и замедление записи.', 'Скорость воспроизведения'],
    en: ['Audio speed', 'Speed up or slow down a recording.', 'Playback speed'] },
] as const;
export type AudioToolId = typeof audioTools[number]['id'];
export type AudioRoute = Exclude<typeof audioTools[number]['route'], null>;
export function audioToolPath(route: AudioRoute, lang: Lang) {
  return (lang === 'en' ? '/en/' : '/') + route + '/';
}
export const audioCategories = {
  all: { ru: 'Все', en: 'All' },
  format: { ru: 'Конвертация и сжатие', en: 'Conversion & compression' },
  edit: { ru: 'Редактирование', en: 'Editing' },
} as const;
export function audioToolCopy(id: AudioToolId, lang: Lang) {
  return audioTools.find(tool => tool.id === id)![lang];
}

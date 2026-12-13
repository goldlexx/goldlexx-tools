import type { Lang } from '../i18n.ts';

export const audioTools = [
  { id: 'audio-convert', icon: 'convert', category: 'format',
    ru: ['Конвертер в WAV', 'Преобразование аудио в WAV PCM 16-bit.', 'Выход: WAV · PCM16'],
    en: ['Convert to WAV', 'Convert audio to WAV PCM 16-bit.', 'Output: WAV · PCM16'] },
  { id: 'audio-compress', icon: 'compress', category: 'format',
    ru: ['Сжатие аудио', 'Уменьшение размера аудиофайлов.', 'Битрейт · Качество'],
    en: ['Compress audio', 'Reduce audio file size.', 'Bitrate · Quality'] },
  { id: 'audio-trim', icon: 'audio-trim', category: 'edit',
    ru: ['Обрезка аудио', 'Выбор нужного фрагмента записи.', 'Начало · Конец'],
    en: ['Trim audio', 'Select a section of a recording.', 'Start · End'] },
  { id: 'audio-merge', icon: 'audio-merge', category: 'edit',
    ru: ['Объединение аудио', 'Соединение нескольких записей в одну.', 'Порядок файлов'],
    en: ['Merge audio', 'Combine several recordings into one.', 'File order'] },
  { id: 'audio-volume', icon: 'audio-volume', category: 'edit',
    ru: ['Громкость аудио', 'Изменение громкости и пиковая нормализация.', 'Усиление · Нормализация'],
    en: ['Audio volume', 'Adjust gain and normalize peak levels.', 'Gain · Peak normalization'] },
  { id: 'audio-speed', icon: 'audio-speed', category: 'edit',
    ru: ['Скорость аудио', 'Ускорение и замедление записи.', 'Скорость воспроизведения'],
    en: ['Audio speed', 'Speed up or slow down a recording.', 'Playback speed'] },
] as const;
export type AudioToolId = typeof audioTools[number]['id'];
export const audioCategories = {
  all: { ru: 'Все', en: 'All' },
  format: { ru: 'Конвертация и сжатие', en: 'Conversion & compression' },
  edit: { ru: 'Редактирование', en: 'Editing' },
} as const;
export function audioToolCopy(id: AudioToolId, lang: Lang) {
  return audioTools.find(tool => tool.id === id)![lang];
}

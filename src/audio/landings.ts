// One intent-specific route per supported format pair; shared converter/extractor.
export type AudioLanding = {
  slug:string;
  tool:'convert'|'extract';
  output:'mp3'|'wav';
  monthly:number;
  ru:{title:string;description:string};
  en:{title:string;description:string};
};
export const audioLandings:readonly AudioLanding[] = [
  {
    "slug": "mp4-to-mp3",
    "tool": "extract",
    "output": "mp3",
    "monthly": 201000,
    "ru": {
      "title": "MP4 в MP3",
      "description": "Извлеките основную звуковую дорожку из MP4 в MP3. Выберите битрейт результата; видеофайл остаётся на устройстве. В MP4 должна быть поддерживаемая звуковая дорожка."
    },
    "en": {
      "title": "MP4 to MP3",
      "description": "Extract the primary audio track from an MP4 video as MP3. Choose the output bitrate; your video stays on your device. A supported audio track is required."
    }
  },
  {
    "slug": "m4a-to-mp3",
    "tool": "convert",
    "output": "mp3",
    "monthly": 49500,
    "ru": {
      "title": "M4A в MP3",
      "description": "Преобразуйте запись M4A в MP3 для совместимости с проигрывателями. Повторное сжатие с потерями не улучшает исходное качество. Поддержка входного кодека зависит от браузера."
    },
    "en": {
      "title": "M4A to MP3",
      "description": "Convert an M4A recording to MP3 for player compatibility. Lossy re-encoding cannot improve the original quality. Input codec support depends on your browser."
    }
  },
  {
    "slug": "wav-to-mp3",
    "tool": "convert",
    "output": "mp3",
    "monthly": 33100,
    "ru": {
      "title": "WAV в MP3",
      "description": "Уменьшите размер WAV, сохранив запись в MP3 с выбранным битрейтом. MP3 использует сжатие с потерями; сохраните исходный WAV, если нужна исходная запись."
    },
    "en": {
      "title": "WAV to MP3",
      "description": "Reduce the size of a WAV recording by encoding it as MP3 at your chosen bitrate. MP3 is lossy; keep the original WAV if you need the original recording."
    }
  },
  {
    "slug": "mp3-to-wav",
    "tool": "convert",
    "output": "wav",
    "monthly": 33100,
    "ru": {
      "title": "MP3 в WAV",
      "description": "Декодируйте MP3 в WAV PCM16 для редактирования. Размер файла обычно увеличится; конвертация не восстанавливает данные, потерянные при сжатии MP3."
    },
    "en": {
      "title": "MP3 to WAV",
      "description": "Decode MP3 to PCM16 WAV for editing. File size usually increases; conversion cannot restore information lost in MP3 compression."
    }
  },
  {
    "slug": "ogg-to-mp3",
    "tool": "convert",
    "output": "mp3",
    "monthly": 9900,
    "ru": {
      "title": "OGG в MP3",
      "description": "Преобразуйте поддерживаемую запись Ogg в MP3 с выбранным битрейтом. Контейнер Ogg может содержать разные кодеки; доступность декодирования зависит от браузера."
    },
    "en": {
      "title": "OGG to MP3",
      "description": "Convert a supported Ogg recording to MP3 at your chosen bitrate. Ogg may contain different codecs; decoding support depends on your browser."
    }
  },
  {
    "slug": "flac-to-mp3",
    "tool": "convert",
    "output": "mp3",
    "monthly": 6600,
    "ru": {
      "title": "FLAC в MP3",
      "description": "Создайте компактную MP3-копию записи FLAC. MP3 сжимает звук с потерями, поэтому для архивного хранения сохраните оригинал FLAC."
    },
    "en": {
      "title": "FLAC to MP3",
      "description": "Make a compact MP3 copy of a FLAC recording. MP3 uses lossy compression, so keep the original FLAC for archival quality."
    }
  }
];

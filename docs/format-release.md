# Форматные входы: сборка, контроль и план переноса

## Локальная проверка

Рабочий каталог — корень репозитория после установки зависимостей согласно lock-файлу.
Нужны Chromium для Playwright и ffmpeg/ffprobe. Обычная сборка PHOTO/DOCUMENTS
остаётся релизной; для превью задавать **IMAGE_TOOLS_PREVIEW=true**. Этот флаг
приоритетнее AUDIO_PRODUCTION и VIDEO_PRODUCTION. Сборку превью не публиковать
на рабочем домене. Адреса canonical и hreflang указывают на владельцев маршрутов,
а не на тестовый хост. 34 страницы — входы в действующие инструменты, не копии движков.

```sh
set -e
export IMAGE_TOOLS_READY_DIRECTIONS=photo,documents,audio,video
for site in audio video documents photo; do
  IMAGE_TOOLS_DIRECTION=$site IMAGE_TOOLS_PREVIEW=true npm run build
done
node qa/format-preview.mjs

# Важно: после preview заново собрать релиз, без IMAGE_TOOLS_PREVIEW.
unset IMAGE_TOOLS_PREVIEW
for site in audio video documents photo; do
  IMAGE_TOOLS_DIRECTION=$site AUDIO_PRODUCTION=true VIDEO_PRODUCTION=true npm run build
done
node qa/format-shell.mjs
node qa/format-landings.mjs
node qa/stage3-order.mjs
```

При наличии dist и dist-portal проверяются также отсутствие файлов-дублей и
ссылок на форматные страницы в их sitemap. Для скриншотов указать, например,
`FORMAT_SCREENSHOTS=qa-results/formats/ node qa/format-shell.mjs`.
Тесты выполняются локально. Полные адреса в журнале — канонические имена,
а не результаты проверки боевого сайта. Тема, поиск и диалог конфиденциальности
используют штатный JS. Меню направлений в подвале, CTA и переключатель языка
доступны без JS. Без JS клиентская обработка файлов не запускается.

MKV → MP4 и WebM → MP4 закрыты: нет подтверждённого H.264/AAC с корректным
звуком на всей целевой матрице. Успешный перенос готовой дорожки AAC из MOV
не доказывает возможность её кодирования. Для OGG проверен Opus, для MOV —
AVC/AAC, без гарантии HEVC.

## Точечные 301 — план, не применён

На 16.12.2026 старые пути на docs отвечают 404. После разрешения владельца:
убедиться, что цели на PHOTO отвечают 200, язык и self-canonical совпадают,
затем настроить две **точные** пары в HTTP-слое, обслуживающем docs.goldlexx.ru:

| Host | Точный путь | HTTP | Location |
|---|---|---|---|
| docs.goldlexx.ru | /photo-to-pdf/ | 301 | https://photo.goldlexx.ru/photo-to-pdf/ |
| docs.goldlexx.ru | /en/photo-to-pdf/ | 301 | https://photo.goldlexx.ru/en/photo-to-pdf/ |

Не подставлять произвольный путь, параметры или домен из входящего запроса.
Пример для Nginx, только в существующем HTTPS-блоке server_name docs.goldlexx.ru
(не default_server), до других перенаправлений. Проверяем исходный путь до
нормализации: location = сам по себе допускает также удвоенный слеш или
процентное кодирование. Входящая строка запроса не переносится:

```nginx
if ($request_uri ~ ^/photo-to-pdf/([?]|$))    { return 301 https://photo.goldlexx.ru/photo-to-pdf/; }
if ($request_uri ~ ^/en/photo-to-pdf/([?]|$)) { return 301 https://photo.goldlexx.ru/en/photo-to-pdf/; }
```

При прямой публикации на GitHub Pages файл _redirects не создаёт такой HTTP-ответ.
Не подменять 301 страницей 200, meta refresh или JS-переходом. Если нет доступного
HTTP-слоя для правил, требуется отдельное решение владельца о хостинге.
DNS, CDN и конфигурация серверов в рамках локального этапа не меняются.

Приёмка после разрешённого изменения: запросить GET и HEAD без следования
редиректам, сравнить точный статус и Location, затем проверить один переход
к 200 без цикла и смены языка. Проверить контрольный несуществующий URL:
404/410, не редирект на главную. В sitemap оставить страницы только у владельца.
У tools.goldlexx.ru пути /compress/ и /en/compress/ уже отвечают 301 на
соответствующие адреса PHOTO; не менять. Снятые пути без аналога оставлять 404/410.
Откат — убрать только два добавленных правила, вернуть исходную конфигурацию
и повторить проверки. Учесть кэширование 301 клиентами и промежуточными узлами.

## Дополнительная проверка в CI

Задание `release-tools` в CI дополняет прежние тесты, а не заменяет их. Работает
на Ubuntu с Node 24, после `npm ci --ignore-scripts`, установки FFmpeg с ffprobe
и `npx playwright install --with-deps chromium firefox webkit`. Нужны libx264, AAC, VP9,
Opus, фильтр ebur128, Chromium с поддержкой AVC и Python с пакетами Pillow,
PyMuPDF и Playwright (версии в `.github/workflows/ci.yml`). Если используется venv,
передайте `PYTHON=/путь/к/venv/bin/python`. Для Python используется Chromium из
установки Node Playwright, отдельное скачивание браузера не нужно.

`npm run qa:release-tools` запускает следующие группы по порядку. Для локальной
проверки одной группы: `npm run qa:release-tools -- fixtures`. Сначала выполните
`npm run qa:release-tools -- builds`, если артефактов нет или исходники изменились.

- `builds`: проверка PDF-движков и типов, четыре preview, проверка noindex и
  отсутствия sitemap, затем шесть локальных сборок с корнем `/` и четырьмя
  активными направлениями (включая варианты portal и combined).
- `routes`: точные адреса sitemap, HTML и SW; проверка приватности SW и порядка
  карточек. Ожидается 46 PHOTO, 34 DOCUMENTS, 46 AUDIO, 46 VIDEO, 2 PORTAL и
  64 combined. Отдельные страницы форматов не считаются инструментами.
- `fixtures`: CropBox и подписанный PDF в Chromium; пиксели, ZIP и ICO в Chromium
  и WebKit. Серверы запускаются только на loopback со свободным портом.
- `audio`: экспорт AAC с контролем конца записи в Chromium, Firefox и WebKit;
  мобильное окно и границы WAV 128 МиБ в Chromium.
- `lufs`: контроль измерений и результатов браузера через FFmpeg.
- `video`: расчёт размера, реальные наложения и контроль сжатия, включая отказ
  при неподдерживаемом кодировщике. Аудио AAC без перекодирования не подтверждает
  поддержку кодирования AAC.
- `formats`: оболочка и операции через форматные входы. Браузерные проверки
  с узким окном не заменяют приёмку на физических телефонах.

Для веток, затрагивающих только документацию, новая группа не нужна. Расписание,
ручной запуск и изменения приложений, шаблонов, зависимостей или QA её включают.
Проверка сама ничего не публикует.

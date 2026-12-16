import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { formats, formatLinks, displayFormat } from '../src/format-links.ts';

import { renderHeader, renderFooter } from '../src/ui/shell.ts';
import { documentPrivacyHead } from '../src/documents/privacy.ts';
import { directionForBuild } from '../src/directions.ts';
import { getLocale } from '../src/i18n.ts';

const notes = {
  'm4a-to-mp3': ['Для записи диктофона с AAC. Если браузер не читает дорожку, проверьте кодек: расширение M4A бывает и у ALAC.', 'For AAC voice memos. If decoding fails, check the codec: M4A can also contain ALAC.'],
  'wav-to-mp3': ['Преобразуйте запись WAV в MP3, чтобы уменьшить размер файла перед отправкой. Для речи попробуйте 128 кбит/с, для музыки — 192 кбит/с. Сохраните WAV для монтажа.', 'Convert a WAV recording to MP3 for a smaller file to share. Try 128 kbps for speech or 192 kbps for music. Keep the WAV for editing.'],
  'mp3-to-wav': ['Для редакторов, которым нужен PCM 16 бит. Освободите место: минута стерео 44,1 кГц займёт около 10 МБ. Потерянные частоты не вернутся.', 'For editors requiring 16-bit PCM. Allow about 10 MB per minute of 44.1 kHz stereo. Decoding cannot recover discarded frequencies.'],
  'ogg-to-mp3': ['Для голосовых сообщений Ogg Opus. Проверьте начало и конец фразы после преобразования. Поддержка других кодеков Ogg зависит от браузера.', 'For Ogg Opus voice messages. Check both ends of the phrase after conversion. Other Ogg codecs depend on browser support.'],
  'flac-to-mp3': ['Для плеера без FLAC. Сравните тихие фрагменты на 256 и 320 кбит/с. Храните оригинал отдельно: MP3 сжимает звук с потерями.', 'For players without FLAC support. Compare quiet passages at 256 and 320 kbps. Archive the original separately because MP3 is lossy.'],
  'mp4-to-mp3': ['Чтобы сохранить речь без картинки, убедитесь, что в ролике есть звук. Проверено на MP4 с AAC. У немого видео извлекать нечего.', 'Save dialogue without the picture. Check that the clip has an audio track first. Tested with AAC in MP4; silent clips have no audio to extract.'],
  'mov-to-mp4': ['Для MOV с H.264 и AAC возможна смена контейнера без пересжатия. Проверьте дорожки в инспекторе: для HEVC этот сценарий не гарантирован.', 'MOV with H.264 and AAC can be repackaged without re-encoding. Check tracks in the inspector first; this workflow is not guaranteed for HEVC.'],
  'mp4-to-webm': ['Для ролика на сайте. Начните с короткого MP4 с H.264 и AAC: перекодирование требует поддержки кодеков браузером. Сверьте звук и движение в конце.', 'Prepare a web clip. Start with a short H.264/AAC MP4 because transcoding needs browser codec support. Check lip sync at the end.'],
  'avif-to-jpg': ['Для загрузки фото в старую форму. Сравните светлые области с оригиналом: JPG не рассчитан на сохранение HDR и прозрачности.', 'For older upload forms. Compare highlights with the original: do not rely on JPG to preserve HDR or transparency.'],
  'webp-to-jpg': ['Для статичных картинок из браузера. Проверьте края вырезанного объекта: JPG убирает прозрачность. Для анимации этот способ не подходит.', 'For still web images. Inspect cutout edges because JPG removes transparency. This is not an animation workflow.'],
  'png-to-jpg': ['Для фотографий в тяжёлом PNG. Сравните размер и мелкие детали. Если на скриншоте расплылись буквы, лучше оставить PNG.', 'For photos stored as large PNG files. Compare size and fine details. If text on a screenshot blurs, keep the PNG.'],
  'jpg-to-png': ['Для следующего этапа редактирования без повторного JPEG-сжатия. Ползунок качества не нужен. Файл может вырасти, дефекты исходника останутся.', 'Continue editing without another JPEG compression pass. No quality slider is needed. Size may increase and existing artifacts remain.'],
  'png-to-webp': ['Для графики на сайте. Проверьте полупрозрачные края и мелкие значки при масштабе 100%. Если WebP тяжелее, сохраните исходный PNG.', 'For web graphics. Inspect translucent edges and small icons at 100% zoom. Keep the original PNG if WebP is larger.'],
  'jpg-to-pdf': ['Для фотографий документов. Разложите снимки по порядку страниц и проверьте ориентацию каждого листа. Текст останется изображением.', 'For photographed documents. Arrange shots in page order and check each page orientation. Text stays inside the image.'],
  'png-to-pdf': ['Для серии скриншотов. Проверьте читаемость мелкого шрифта и поля на страницах разной ширины. Это сборка страниц, а не распознавание текста.', 'For sets of screenshots. Check small type and margins on pages of different widths. This assembles pages rather than recognizing text.'],
  'pdf-to-jpg': ['Для отправки выбранных страниц скана. Настройте качество на одной странице и проверьте печати перед экспортом всего диапазона.', 'Share selected scan pages. Tune JPEG quality on one page and inspect stamps before exporting the whole range.'],
  'pdf-to-png': ['Для схем и мелкого текста. Выберите нужные страницы и проверьте тонкие линии при увеличении. PNG не добавит JPEG-артефактов, но текст перестанет выделяться.', 'For diagrams and small print. Select pages and zoom in to check fine lines. PNG avoids new JPEG artifacts but text is no longer selectable.'],
};

export async function buildFormats(direction, dist, base, origin, production=true) {
  if (!Object.hasOwn(formats, direction)) return [];
  const dir = directionForBuild(direction);
  const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));
  const entry = manifest['src/format-shell.ts'].file;
  const pages=[];
  for(const [route, slugs] of Object.entries(formats[direction] ?? {})){
    for(const lang of ['ru','en']){
      const ru=lang==='ru', prefix=ru?'':'en/';
      const file=new URL(prefix+route+'/index.html',dist);
      const html=await readFile(file,'utf8');
      if(direction!=='photo') await writeFile(file,html.replace('</main>',formatLinks(route,slugs,lang)+'</main>'));
      const privacy=direction==='photo' ? documentPrivacyHead : (html.match(/<meta (?:http-equiv="Content-Security-Policy"|name="referrer")[^>]*>/g) ?? []).join('\n') || documentPrivacyHead;
      const styles=html.match(/<link rel="stylesheet"[^>]*>/g).join('\n');
      for(const slug of slugs){
        const [from,to]=slug.split('-to-');
        const title=displayFormat(from)+(ru?' в ':' to ')+displayFormat(to);
        const note=notes[slug][ru?0:1];
        const path=prefix+slug+'/';
        const url=origin+base;
        const href='../'+route+'/'+(to==='pdf'?'':'#output-'+to);
        const label=ru?'Открыть инструмент':'Open tool';
        const step=ru?'Выберите файл '+displayFormat(from)+', запустите обработку и скачайте результат в формате '+displayFormat(to)+'.':'Choose your '+displayFormat(from)+' file, run the tool and download the '+displayFormat(to)+' result.';
        await mkdir(new URL(path,dist),{recursive:true});
        await writeFile(new URL(path+'index.html',dist),`<!doctype html>
<html lang="${lang}" data-theme="light" data-direction="${dir}"><head>
<meta charset="utf-8">${privacy}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | GOLDLEXX</title><meta name="description" content="${note}">
<meta name="robots" content="${production?'index,follow':'noindex,nofollow'}">
<link rel="canonical" href="${url+path}">
<link rel="alternate" hreflang="ru" href="${url+slug}/">
<link rel="alternate" hreflang="en" href="${url}en/${slug}/">
<link rel="alternate" hreflang="x-default" href="${url+slug}/">
<link rel="icon" type="image/svg+xml" href="${base}favicon.svg">
${styles}
<noscript><style>.ecosystem-header .desktop-settings{display:flex}.ecosystem-header button,#site-privacy-trigger{display:none}</style></noscript>
<script type="module" src="${base+entry}"></script></head><body>
<a class="skip-link" href="#main-content">${getLocale(lang).skipLink}</a>
${renderHeader(lang,base,dir,route,slug)}
<main id="main-content" tabindex="-1" class="container main-shell ws-body"><article class="u-howto workspace-help"><h1>${title}</h1>
<p>${note}</p><p>${step}</p><a class="btn btn--primary" href="${href}">${label}: ${title}</a>
</article></main>
${renderFooter(lang,base,true,dir)}</body></html>`);
        pages.push({path:base+path,file:path+'index.html',lang,slug});
      }
    }
  }
  return pages;
}

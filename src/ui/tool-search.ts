import { documentCatalogItems } from '../documents/catalog.ts';
import { getLocale, type Lang } from '../i18n.ts';
import { audioTools, audioToolPath } from '../audio/registry.ts';
import { videoTools, videoToolPath } from '../video/registry.ts';
import { directionHref, isDirectionReady } from '../directions.ts';
import { photoCatalogItems } from './catalog.ts';
import { catalogSearchText, escapeCatalogText as esc, searchField } from './catalog-components.ts';
import { icon } from './icons.ts';
import type { Direction } from './shell.ts';

const keywords: Record<string,string> = {
  'compress':'сжать уменьшить вес оптимизировать reduce shrink compress jpeg jpg png webp',
  'compress-target':'уменьшить вес до кб килобайт target KB MB',
  'crop':'кадрировать вырезать обрезать crop trim',
  'resize':'размер разрешение пиксели масштаб увеличить image dimensions pixels scale',
  'convert':'формат преобразовать change format JPG PNG WebP AVIF',
  'collage':'соединить объединить фото фото сетка combine pictures',
  'heic-to-jpg':'айфон iphone heif heic jpeg jpg',
  'photo-to-pdf':'фото в пдф jpg jpeg png webp скан images pdf',
  'watermark':'добавить наложить водяной знак фото',
  'pdf-watermark':'добавить наложить водяной знак',
  'video-watermark':'добавить наложить водяной знак',
  'video-subtitles':'наложить добавить субтитры вшить embed subtitles',
  'remove-exif':'скрыть hide удалить геолокацию метаданные гпс gps exif metadata',
  'pdf-merge':'склеить соединить объединить собрать пдф combine join concatenate pdf',
  'pdf-split':'разбить разделить извлечь страницы пдф extract split pdf',
  'pdf-compress':'сжать уменьшить вес пдф shrink reduce compress pdf',
  'pdf-compress-target':'пдф кб мегабайт размер target KB MB pdf',
  'pdf-to-images':'сохранить страницы картинками image raster jpg jpeg png pdf',
  'pdf-protect':'зашифровать пароль encrypt password pdf',
  'pdf-unlock':'убрать пароль снять защиту decrypt password pdf',
  'audio-extract':'извлечь звук из видео видео в mp3 mp4 в mp3 mov webm extract audio video to mp3',
  'audio-ringtone':'рингтон мелодия звонок на телефон обрезать музыку ringtone maker phone ring',
  'audio-reverse':'обратное воспроизведение аудио задом наперед реверс reverse audio backwards',
  'audio-record':'диктофон записать звук голос микрофон voice recorder record audio microphone',
  'audio-metadata':'метаданные теги mp3 id3 обложка альбом исполнитель metadata tags cover art',
  'audio-compress':'аудио сжатие сжать размер битрейт compress bitrate reduce size',
  'audio-convert':'аудио конвертер конвертировать преобразовать wav mp3 flac ogg opus m4a',
  'audio-trim':'аудио обрезать вырезать фрагмент начало конец trim cut',
  'audio-equalizer':'аудио эквалайзер басы частоты equalizer bass boost treble',
  'audio-denoise':'аудио речь убрать шум шумоподавление denoise noise reduction speech',
  'audio-silence':'аудио тишина пауза паузы удалить silence pause dead air',
  'audio-split':'аудио разделить разбить части split segment',
  'audio-merge':'аудио объединить соединить склеить несколько записей merge join',
  'audio-volume':'аудио громкость усилить тише громче нормализация normalize gain',
  'audio-pitch':'аудио высота тональность тон голос полутона pitch shift key semitone',
  'audio-speed':'аудио скорость ускорить замедлить темп высота тона pitch speed',
  'video-inspector':'видео свойства параметры кодек контейнер разрешение частота кадров дорожки метаданные video metadata codec container resolution fps tracks',
  'video-compressor':'сжатие видео сжать уменьшить размер видео качество compress video reduce file size bitrate',
  'video-resizer':'изменить разрешение видео размер кадра ширина высота 720p 1080p 4k video resize resolution scale',
  'video-cropper':'кадрирование видео обрезать края область кадра crop video cropper',
  'video-trimmer':'обрезка видео обрезать вырезать фрагмент начало конец video trim cut clip',
  'video-converter':'видео конвертер конвертировать преобразовать mp4 mov mkv webm h264 avc aac vp9 opus video converter convert',
  'video-rotator':'повернуть перевернуть отразить видео rotate flip mirror',
  'video-muter':'убрать удалить отключить звук видео mute remove sound',
  'video-frames':'кадр скриншот видео картинка png jpg screenshot frame extract',
  'video-gif':'mp4 в gif видео в гиф video to gif animation',
  'gif-video':'gif в mp4 гиф в видео gif to mp4',
  'video-reverse':'видео задом наперед обратное воспроизведение reverse',
  'video-slideshow':'слайд шоу видео из фото slideshow photo to video',
  'video-loop':'повторить зациклить видео repeat loop',
  'video-merge':'склеить соединить объединить видео merge join concatenate',
  'video-speed':'ускорить замедлить видео slow motion speed up',
  'video-sound':'музыка звук наложить заменить добавить аудио add music audio',
  'video-split':'разбить разделить видео на части split video',
};

export function searchTools(lang:Lang,base:string,query:string,preferred:Direction='portal') {
  const photos=photoCatalogItems(lang,base);
  const docs=documentCatalogItems(lang,base).filter(item=>item.direction==='documents');
  const audio=(preferred==='audio'||isDirectionReady('audio'))?audioTools.flatMap(tool=>tool.route?[{
    id:tool.id,direction:'audio' as const,href:directionHref('audio',base,audioToolPath(tool.route,lang)),
    iconName:tool.icon,title:tool[lang][0],searchText:[...tool.ru,...tool.en].join(' '),
  }]:[]):[];
  const video=(preferred==='video'||isDirectionReady('video'))?videoTools.map(tool=>({
    id:tool.id,direction:'video' as const,href:directionHref('video',base,videoToolPath(tool.route,lang)),
    iconName:tool.icon,title:tool[lang][0],searchText:[...tool.ru,...tool.en].join(' '),
  })):[];
  const ordered=preferred==='documents'?[...docs,...photos,...audio,...video]
    :preferred==='audio'?[...audio,...photos,...docs,...video]
    :preferred==='video'?[...video,...photos,...docs,...audio]
    :[...photos,...docs,...audio,...video];
  // A standalone typographic dash separates the title and format on cross-link cards.
  const words=catalogSearchText(query,lang).split(/\s+/).filter(word=>word&&word!=='—'&&word!=='–');
  return ordered.filter((item,index)=>ordered.findIndex(candidate=>candidate.id===item.id)===index&&
    words.every(word=>catalogSearchText(item.searchText+' '+item.id+' '+(keywords[item.id]??'')+
      (item.direction==='documents'?' pdf пдф':item.direction==='video'?' видео video':item.direction==='audio'?' аудио audio звук sound':' изображения photo image'),lang).includes(word)));
}

type Result = ReturnType<typeof searchTools>[number];
export function searchResultLink(item:Result,lang:Lang,spa=false) {
  const label=item.direction==='documents'?(lang==='ru'?'Документы':'Documents'):item.direction==='audio'?(lang==='ru'?'Аудио':'Audio'):item.direction==='video'?(lang==='ru'?'Видео':'Video'):(lang==='ru'?'Фото':'Images');
  const nav=spa&&item.direction==='images'&&!item.href.startsWith('http')?' data-nav="'+esc(item.id)+'"':'';
  const kind=item.direction==='audio'?'audio':item.direction==='video'?'video':item.direction==='documents'||item.id==='photo-to-pdf'?'pdf':'image';
  return '<a class="search-result" data-tool-kind="'+kind+'" href="'+esc(item.href)+'"'+nav+'><span class="search-result__icon">'+icon(item.iconName,20)+'</span><span>'+esc(item.title)+'</span><small>'+label+'</small>'+icon('arrowRight',16)+'</a>';
}
function bindResults(input:HTMLInputElement,results:HTMLElement,lang:Lang,base:string,direction:Direction,initial:boolean,spa=false) {
  const update=()=>{
    const query=input.value.trim();
    results.hidden=!initial&&!query;
    if(results.hidden)return;
    const matches=searchTools(lang,base,query,direction).slice(0,10);
    results.innerHTML=matches.length?matches.map(item=>searchResultLink(item,lang,spa)).join(''):'<p>'+(lang==='ru'?'Ничего не найдено. Попробуйте название или формат файла.':'No tools found. Try a name or file format.')+'</p>';
  };
  input.addEventListener('input',update);
  input.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'){const first=results.querySelector('a');if(first){event.preventDefault();first.focus();}}
  });
  update();
}
export function bindPortalSearch(lang:Lang,base:string) {
  const input=document.querySelector<HTMLInputElement>('#portal-tool-search');
  const results=document.querySelector<HTMLElement>('#portal-search-results');
  if(input&&results)bindResults(input,results,lang,base,'portal',false);
}
export function bindToolSearch(lang:()=>Lang,base:string,direction:()=>Direction,spa=false) {
  // WCAG 2.1.4: keep the existing shortcut, but let users of speech input turn it off.
  const key='goldlexx.search-slash-off';
  let shortcut=true;
  try { shortcut=localStorage.getItem(key)!=='1'; } catch { /* Optional preference. */ }
  function open(){
    if(document.querySelector('dialog[open]'))return;
    const language=lang(),t=getLocale(language),dialog=document.createElement('dialog');
    dialog.id='tool-search-dialog';dialog.className='u-dialog tool-search-dialog';dialog.setAttribute('aria-labelledby','tool-search-title');
    dialog.innerHTML='<div class="tool-search-dialog__title"><h2 id="tool-search-title">'+esc(t.searchLabel)+'</h2><form method="dialog"><button class="icon-btn" aria-label="'+(language==='ru'?'Закрыть':'Close')+'">'+icon('close')+'</button></form></div>'+
      searchField('global-tool-search',t.searchLabel,language==='ru'?'Название инструмента или формат':'Tool name or file format')+
      '<button type="button" class="search-shortcut" role="switch">'+
      (language==='ru'?'Поиск по клавише «/»':'Search with the / key')+'<span aria-hidden="true"></span></button>'+
      '<div class="search-results" aria-live="polite"></div>';
    const toggle=dialog.querySelector<HTMLButtonElement>('.search-shortcut')!;
    const sync=()=>{
      toggle.setAttribute('aria-checked',String(shortcut));
      toggle.querySelector('span')!.textContent=language==='ru'?(shortcut?'Вкл.':'Выкл.'):(shortcut?'On':'Off');
    };
    sync();
    toggle.addEventListener('click',()=>{
      shortcut=!shortcut;
      sync();
      try {
        if(shortcut)localStorage.removeItem(key);
        else localStorage.setItem(key,'1');
      } catch { /* The preference still applies in this document. */ }
    });
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();dialog.close();}
    });
    dialog.addEventListener('click',event=>{
      if((event.target as Element).closest('.search-result')&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey)dialog.close();
    });
    const input=dialog.querySelector<HTMLInputElement>('input')!;
    bindResults(input,dialog.querySelector('.search-results')!,language,base,direction(),true,spa);
    dialog.showModal();input.focus();
  }
  document.getElementById('tool-search-toggle')?.addEventListener('click',open);
  document.addEventListener('keydown',event=>{
    if(shortcut&&!event.isComposing&&event.key==='/'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!(event.target as Element).closest('input, textarea, select, [contenteditable], dialog')){
      event.preventDefault();open();
    }
  });
}

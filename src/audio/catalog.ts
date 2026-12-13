import type { Lang } from '../i18n.ts';
import { catalogIntro, catalogSearchText, catalogTab, escapeCatalogText as esc, faqBody, searchField } from '../ui/catalog-components.ts';
import { icon } from '../ui/icons.ts';
import { renderHeader, renderFooter } from '../ui/shell.ts';
import { audioCategories, audioTools } from './registry.ts';

const copy = {
  ru: { title: 'Инструменты для аудио в браузере', description: 'Бесплатно, без регистрации. Файлы остаются на вашем устройстве.',
    preview: 'Предварительная версия каталога. Обработка аудио ещё не подключена.', tools: 'Инструменты в разработке',
    search: 'Поиск по инструментам', placeholder: 'Название инструмента', filters: 'Категории инструментов',
    planned: 'В разработке', empty: 'Инструменты не найдены.', skip: 'Перейти к инструментам',
    privacy: 'Аудио будет обрабатываться локально, без загрузки на сервер и аналитики.', faq: 'Частые вопросы',
    missing: 'Страница не найдена', back: 'К каталогу' },
  en: { title: 'Audio tools in your browser', description: 'Free, no sign-up. Files stay on your device.',
    preview: 'Catalog preview. Audio processing is not connected yet.', tools: 'Tools in development',
    search: 'Search tools', placeholder: 'Tool name', filters: 'Tool categories',
    planned: 'In development', empty: 'No matching tools.', skip: 'Skip to tools',
    privacy: 'Audio will be processed locally, without uploads or analytics.', faq: 'Frequently asked questions',
    missing: 'Page not found', back: 'Back to catalog' },
} as const;
const faq = {
  ru: [
    ['Когда можно будет обработать файл?', 'Инструменты появятся после реализации, проверки форматов и приёмки. Сейчас доступен предварительный каталог.'],
    ['Будут ли файлы отправляться на сервер?', 'Нет. Обработка будет локальной в браузере. Временные результаты могут храниться на устройстве.'],
    ['Какие форматы будут доступны?', 'Поддержка зависит от браузера и профиля файла. Проверенные форматы будут указаны в каждом готовом инструменте.'],
  ],
  en: [
    ['When can I process files?', 'Tools will become available after implementation, format verification and acceptance. This is a catalog preview.'],
    ['Will files be uploaded?', 'No. Processing will take place locally in your browser. Temporary outputs may be stored on your device.'],
    ['Which formats will be supported?', 'Support depends on your browser and the file profile. Each released tool will list verified formats.'],
  ],
} as const;
export function audioCatalogContent(lang: Lang) {
  const t = copy[lang];
  const cards = audioTools.map(tool => {
    const [title, description, meta] = tool[lang];
    const search = [...tool.ru, ...tool.en].join(' ');
    return '<article class="tool-card compact-tile audio-planned-card" data-audio-category="'+tool.category+'" data-audio-search="'+esc(search)+'">'+
      '<span class="tool-card__icon">'+icon(tool.icon,24)+'</span><div class="tool-card__body"><h3 class="compact-tile__title">'+esc(title)+'</h3>'+
      '<p>'+esc(description)+'</p><small>'+esc(meta)+'</small></div></article>';
  }).join('');
  const tabs = Object.entries(audioCategories).map(([id, names]) => catalogTab(id,names[lang],id==='all'?audioTools.length:audioTools.filter(tool=>tool.category===id).length,id==='all')).join('');
  return '<div class="container utility-home audio-home" id="audio-catalog">'+catalogIntro(t.title,t.description)+
    '<p class="audio-preview-note" role="note">'+esc(t.preview)+'</p>'+
    '<div class="directory-toolbar"><div class="cat-tabs" id="audio-categories" role="group" aria-label="'+esc(t.filters)+'">'+tabs+'</div>'+
    searchField('audio-search',t.search,t.placeholder)+'</div>'+
    '<section class="u-section" aria-labelledby="audio-tools-heading"><h2 class="u-section-title" id="audio-tools-heading">'+esc(t.tools)+'</h2>'+
    '<div class="compact-grid audio-grid">'+cards+'</div><p id="audio-empty" class="u-empty" hidden aria-live="polite">'+esc(t.empty)+'</p></section>'+
    '<div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(t.privacy)+'</p></div>'+
    '<section class="u-faq home-faq" aria-labelledby="home-faq-title">'+faqBody(t.faq,faq[lang],'home-faq-title')+'</section></div>';
}
export function renderAudioHtml(template: string, lang: Lang, base: string, missing=false) {
  const t=copy[lang];
  const title=missing?t.missing:t.title;
  // No indexing or claims of working tools during A1. No analytics.
  const head='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' blob: data:; font-src \'self\'; connect-src \'self\'; media-src \'self\' blob:; worker-src \'self\'; child-src \'self\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
    '<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow"><title>'+esc(title)+' — AUDIO TOOLS</title>'+
    '<meta name="description" content="'+esc(t.description)+'">';
  return template.replace(/<html lang="[^"]*"/, '<html lang="'+lang+'"')
    .replace('<!--AUDIO_HEAD-->',()=>head)
    .replace('<!--AUDIO_SKIP-->',()=>esc(t.skip))
    .replace('<div id="shared-header-slot"></div>',()=>renderHeader(lang,base,'audio'))
    .replace('<div id="shared-footer-slot"></div>',()=>renderFooter(lang,base,true,'audio'))
    .replace('<!--AUDIO_CONTENT-->',()=>missing?'<div class="container ws-body"><h1>'+esc(t.missing)+'</h1><a class="btn btn--primary" href="'+esc(base+(lang==='en'?'en/':''))+'">'+esc(t.back)+'</a></div>':audioCatalogContent(lang));
}
export function bindAudioCatalog(lang: Lang) {
  const catalog=document.getElementById('audio-catalog');
  if(!catalog)return;
  const input=catalog.querySelector<HTMLInputElement>('#audio-search')!;
  const tabs=catalog.querySelector<HTMLElement>('#audio-categories')!;
  const cards=[...catalog.querySelectorAll<HTMLElement>('[data-audio-category]')];
  let category='all';
  function update(){
    const query=catalogSearchText(input.value,lang);
    let count=0;
    for(const card of cards){
      const matches=(category==='all'||category===card.dataset.audioCategory)&&catalogSearchText(card.dataset.audioSearch??'',lang).includes(query);
      card.hidden=!matches;if(matches)count++;
    }
    catalog!.querySelector<HTMLElement>('#audio-empty')!.hidden=count>0;
    tabs.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cat===category)));
  }
  input.addEventListener('input',update);
  tabs.addEventListener('click',event=>{
    const button=(event.target as Element).closest<HTMLButtonElement>('button[data-cat]');
    if(!button?.dataset.cat)return;
    category=button.dataset.cat;update();
  });
  update();
}

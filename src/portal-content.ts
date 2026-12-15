import { catalogDirections, directionHomeHref } from './directions.ts';
import { getLocale, type Lang } from './i18n.ts';
import { escapeCatalogText as esc, faqBody, searchField } from './ui/catalog-components.ts';
import { renderHeader, renderFooter } from './ui/shell.ts';
import { searchResultLink, searchTools } from './ui/tool-search.ts';
import { icon } from './ui/icons.ts';
import { audioTools } from './audio/registry.ts';
import { videoTools } from './video/registry.ts';
import { allTools } from './tools.ts';

const popular = ['compress','resize','crop','heic-to-jpg','pdf-merge','pdf-compress','photo-to-pdf','pdf-split'];
const copy = {
  ru:{title:'GOLDLEXX TOOLS — бесплатные инструменты для фото, PDF и аудио онлайн',heading:'Инструменты для фото, PDF и аудио онлайн',description:'Бесплатные инструменты для фото, PDF и аудио: сжатие, обрезка и конвертация изображений, объединение, разделение и защита PDF, обработка аудиозаписей. Без регистрации; файлы остаются на устройстве.',
    ogImageAlt:'GOLDLEXX TOOLS — бесплатные инструменты для фото, PDF и аудио в браузере',
    groups:'Инструменты по направлениям', common:'Популярные операции', planned:'В разработке', count:(n:number)=>`${n} инструментов`, video:'Конвертация, сжатие и редактирование видео.',
    images:'Сжатие, обрезка, изменение размера и конвертация фото.', documents:'Объединение, сжатие, разделение и защита PDF.', audio:'Конвертация, обрезка, объединение, громкость и скорость аудио.',
    benefits:['Файлы остаются на устройстве','Бесплатно, без регистрации','Офлайн после загрузки компонентов'],
    faq:[['Файлы загружаются на сервер?','Нет. Сайт обрабатывает файлы в вашем браузере.'],['Нужна ли регистрация?','Нет. Все доступные инструменты бесплатны и открываются сразу.'],['Можно ли работать без интернета?','Да, после первой загрузки сайта. Для PDF заранее нажмите «Подготовить офлайн» в рабочей области.']]},
  en:{title:'GOLDLEXX TOOLS — free online image, PDF and audio tools',heading:'Online image, PDF and audio tools',description:'Free tools for images, PDFs and audio: compress, crop and convert images, merge, split and protect PDFs, and process audio recordings. No account needed. Files stay on your device.',
    ogImageAlt:'GOLDLEXX TOOLS — free online image, PDF and audio tools in your browser',
    groups:'Explore by file type', common:'Popular tools', planned:'In development', count:(n:number)=>`${n} tools`, video:'Convert, compress and edit video.',
    images:'Compress, crop, resize, and convert images.', documents:'Merge, compress, split, and protect PDFs.', audio:'Convert, trim, merge, adjust volume and change audio speed.',
    benefits:['Files stay on your device','Free, no account needed','Offline once components are saved'],
    faq:[['Are files uploaded to a server?','No. The tools process files in your browser.'],['Do I need an account?','No. Every available tool is free and ready to use.'],['Can I work offline?','Yes, once the site has loaded. For PDF tools, select Prepare offline while you are still connected.']]},
} as const;

export interface SiteVerification {
  google?: string;
  yandex?: string;
}

export function renderPortal(template:string,lang:Lang,base:string,origin:string,verification:SiteVerification={}) {
  const t=copy[lang],locale=getLocale(lang),items=searchTools(lang,base,'');
  const ru=origin+base,en=ru+'en/',canonical=lang==='ru'?ru:en;
  const socialImage=ru+'og-portal-'+lang+'.png';
  const schemas=[
    {'@context':'https://schema.org','@type':'WebSite',name:'GOLDLEXX TOOLS',url:canonical,inLanguage:lang,description:t.description},
    {'@context':'https://schema.org','@type':'FAQPage',mainEntity:t.faq.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))},
  ];
  const schema=JSON.stringify(schemas).replaceAll('<','\\u003c');
  const google=verification.google?.trim(),yandex=verification.yandex?.trim();
  const verificationMeta=(google?'<meta name="google-site-verification" content="'+esc(google)+'">':'')+(yandex?'<meta name="yandex-verification" content="'+esc(yandex)+'">':'');
  const body='<a class="skip-link" href="#main-content">'+esc(locale.skipLink)+'</a>'+renderHeader(lang,base,'portal')+
    '<main id="main-content" class="portal" tabindex="-1"><div class="container portal__inner"><section class="portal-intro" aria-labelledby="portal-title">'+
    '<h1 id="portal-title">'+esc(t.heading)+'</h1><p>'+esc(t.description)+'</p>'+searchField('portal-tool-search',locale.searchLabel,lang==='ru'?'Название инструмента или формат':'Tool name or file format')+
    '<div class="search-results portal-search-results" id="portal-search-results" aria-live="polite" hidden></div></section>'+
    '<section class="portal-section" aria-labelledby="portal-directions"><h2 id="portal-directions">'+t.groups+'</h2><div class="portal-directions">'+catalogDirections.map(direction=>{
      const count=direction.id==='audio'?audioTools.length:direction.id==='video'?videoTools.length:allTools.filter(item=>item.state==='available'&&item.sections.some(section=>section===direction.id)).length;
      return '<a class="direction-card" data-palette="'+direction.palette+'" href="'+esc(directionHomeHref(direction.id,base,lang))+'">'+
        '<div class="direction-card__top">'+icon(direction.id==='images'?'image':direction.id==='documents'?'pdf':direction.id==='video'?'video':'audio-wave',28)+'<span>'+esc(t.count(count))+'</span></div><h3>'+direction[lang]+'</h3><p>'+esc(t[direction.id])+'</p><span class="direction-card__arrow">'+icon('arrowRight',20)+'</span></a>';
    }).join('')+(!catalogDirections.some(direction=>direction.id==='video')?'<article class="direction-card direction-card--planned" data-palette="orange"><div class="direction-card__top">'+icon('video',28)+'<span>'+esc(t.planned)+'</span></div><h3>'+(lang==='ru'?'Видео':'Video')+'</h3><p>'+esc(t.video)+'</p></article>':'')+'</div></section>'+
    '<section class="portal-section" aria-labelledby="portal-popular"><h2 id="portal-popular">'+t.common+'</h2><div class="portal-popular">'+popular.map(id=>searchResultLink(items.find(item=>item.id===id)!,lang)).join('')+'</div></section>'+
    '<ul class="portal-benefits">'+t.benefits.map((label,i)=>'<li>'+icon(['shield','checkCircle','download'][i],20)+esc(label)+'</li>').join('')+'</ul>'+
    '<section class="u-faq portal-faq">'+faqBody(locale.faqTitle,t.faq)+'</section></div></main>'+renderFooter(lang,base,true);
  return template.replace('<html lang="ru"','<html lang="'+lang+'"')
    .replace('<!--PORTAL_HEAD-->', '<title>'+esc(t.title)+'</title><meta name="description" content="'+esc(t.description)+'">'+
      '<meta name="robots" content="index,follow">'+verificationMeta+
      '<link rel="canonical" href="'+esc(canonical)+'"><link rel="alternate" hreflang="ru" href="'+esc(ru)+'"><link rel="alternate" hreflang="en" href="'+esc(en)+'"><link rel="alternate" hreflang="x-default" href="'+esc(ru)+'">'+
      '<meta property="og:type" content="website"><meta property="og:site_name" content="GOLDLEXX TOOLS"><meta property="og:locale" content="'+(lang==='ru'?'ru_RU':'en_US')+'"><meta property="og:locale:alternate" content="'+(lang==='ru'?'en_US':'ru_RU')+'">'+
      '<meta property="og:title" content="'+esc(t.title)+'"><meta property="og:description" content="'+esc(t.description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:image" content="'+esc(socialImage)+'"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/png"><meta property="og:image:alt" content="'+esc(t.ogImageAlt)+'">'+
      '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(t.title)+'"><meta name="twitter:description" content="'+esc(t.description)+'"><meta name="twitter:image" content="'+esc(socialImage)+'"><meta name="twitter:image:alt" content="'+esc(t.ogImageAlt)+'">'+
      '<script type="application/ld+json">'+schema+'</script>')
    .replace('<!--PORTAL_BODY-->',body);
}

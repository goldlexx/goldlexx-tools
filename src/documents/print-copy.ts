import type { Lang } from '../i18n.ts';
import { directionPath } from '../directions.ts';
import { escapeCatalogText as esc, faqBody } from '../ui/catalog-components.ts';
import { workspaceHeading } from '../ui/shell.ts';
import { icon } from '../ui/icons.ts';
import type { PrintDocumentId } from './registry.ts';
import { MAX_PRINT_LENGTH } from './print-core.ts';

export const printToolCopy={
  ru:{
    'markdown-to-pdf':{title:'Markdown в PDF',description:'Откройте Markdown, проверьте оформление и сохраните документ через системное окно печати.',seoDescription:'Бесплатная конвертация Markdown в PDF через браузер. Локальный предпросмотр заголовков, списков и кода. Без загрузки на сервер.',meta:'Markdown · Предпросмотр · Печать'},
    'txt-to-pdf':{title:'TXT в PDF',description:'Вставьте текст или откройте TXT и сохраните документ как PDF через системное окно печати.',seoDescription:'Преобразуйте TXT в PDF онлайн: локальный текстовый предпросмотр и сохранение через печать браузера. Поддержка кириллицы.',meta:'TXT · Предпросмотр · Печать'},
  },
  en:{
    'markdown-to-pdf':{title:'Markdown to PDF',description:'Open Markdown, preview its formatting and save the document using the system print dialog.',seoDescription:'Free Markdown to PDF conversion in your browser. Local preview of headings, lists and code, without uploading files.',meta:'Markdown · Preview · Print'},
    'txt-to-pdf':{title:'TXT to PDF',description:'Paste text or open a TXT file and save the document as PDF using the system print dialog.',seoDescription:'Convert TXT to PDF online with a private text preview and browser print-to-PDF. No uploads or sign-up.',meta:'TXT · Preview · Print'},
  },
} as const;
const labels={
 ru:{source:'Исходный текст',open:'Открыть файл UTF-8',preview:'Предпросмотр',save:'Печать / Сохранить как PDF',clear:'Очистить',heading:'Предпросмотр документа',limit:'До 100 000 символов UTF-16, 5 000 строк и 1 МБ на файл. В окне печати выберите «Сохранить как PDF». Отключите колонтитулы браузера при необходимости.',faq:'Вопросы и ответы',q:'Как сохранить PDF?',a:'Откройте предпросмотр, нажмите кнопку печати и выберите сохранение в PDF, если эта функция доступна в браузере или ОС. Файл формируется системой печати; сайт не загружает его на сервер.',mq:'Какие элементы Markdown поддерживаются?',ma:'Заголовки, абзацы, простые списки, цитаты, блоки кода, жирный и курсивный текст, встроенный код. HTML, изображения и ссылки отображаются текстом и не загружаются.'},
 en:{source:'Source text',open:'Open UTF-8 file',preview:'Preview',save:'Print / Save as PDF',clear:'Clear',heading:'Document preview',limit:'Up to 100,000 UTF-16 code units, 5,000 lines and 1 MB per file. Select Save as PDF in the print dialog. Disable browser headers and footers if desired.',faq:'Questions and answers',q:'How do I save a PDF?',a:'Preview the document, choose Print and select Save as PDF if supported by your browser or operating system. The system print feature creates the file; the site never uploads it.',mq:'Which Markdown features are supported?',ma:'Headings, paragraphs, simple lists, quotations, fenced code, bold, italics and inline code. HTML, images and links are shown as text and are not loaded.'}
} as const;
export function printToolFaq(id:PrintDocumentId,lang:Lang){
 const l=labels[lang];
 return id==='markdown-to-pdf'?[[l.q,l.a],[l.mq,l.ma]] as const:[[l.q,l.a]] as const;
}
export function renderPrintWorkspace(id:PrintDocumentId,lang:Lang,base:string){
 const l=labels[lang],t=printToolCopy[lang][id],home=base.slice(0,-1)+directionPath('documents',lang);
 const accept=id==='markdown-to-pdf'?'.md,.markdown,.txt,text/markdown,text/plain':'.txt,text/plain';
 return workspaceHeading(t.title,lang==='ru'?'К документам':'Documents',home,{description:t.description})+
 '<div class="container doc-tool"><div class="doc-panel text-workspace" id="document-workspace" data-document-tool="'+id+'"><p>'+esc(l.limit)+'</p><div class="text-field"><label for="text-before">'+esc(l.source)+'</label><textarea id="text-before" maxlength="'+MAX_PRINT_LENGTH+'" spellcheck="false" autocomplete="off"></textarea><label for="print-file">'+esc(l.open)+'</label><input id="print-file" type="file" accept="'+accept+'"></div><div class="text-actions"><button type="button" class="btn btn--secondary" id="print-preview-run">'+esc(l.preview)+'</button><button type="button" class="btn btn--primary" id="print-save" disabled>'+esc(l.save)+'</button><button type="button" class="btn btn--secondary" id="print-clear">'+esc(l.clear)+'</button></div><p id="print-status" role="status" aria-live="polite"></p><section id="print-preview-panel" hidden><h2>'+esc(l.heading)+'</h2><article id="print-preview" class="print-preview"></article></section><noscript><p>'+esc(lang==='ru'?'Необходим JavaScript.':'JavaScript is required.')+'</p></noscript></div><section class="u-faq">'+faqBody(l.faq,printToolFaq(id,lang))+'</section><div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(lang==='ru'?'Текст обрабатывается локально.':'Text is processed locally.')+'</p></div></div>';
}

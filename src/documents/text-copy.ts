import type { Lang } from '../i18n.ts';
import { directionPath } from '../directions.ts';
import { escapeCatalogText as esc, faqBody } from '../ui/catalog-components.ts';
import { workspaceHeading } from '../ui/shell.ts';
import { icon } from '../ui/icons.ts';
import { isPrintDocumentId, type TextDocumentId } from './registry.ts';
import { printToolCopy, printToolFaq, renderPrintWorkspace } from './print-copy.ts';
import { MAX_TEXT_LENGTH } from './text-core.ts';

export const textToolCopy={
  ru:{
    ...printToolCopy.ru,
    'word-counter':{title:'Подсчёт слов и символов',description:'Посчитайте слова, символы с пробелами и без пробелов, а также строки в тексте.',seoDescription:'Бесплатный счётчик слов и символов онлайн. Вставьте текст или откройте TXT. Обработка локально в браузере без регистрации.',meta:'Слова · Символы · Строки'},
    'text-compare':{title:'Сравнение текстов',description:'Сравните две версии текста построчно и найдите добавленные и удалённые строки.',seoDescription:'Бесплатное сравнение двух текстов онлайн. Найдите различия по строкам без загрузки данных на сервер.',meta:'Построчное сравнение · TXT'},
  },
  en:{
    ...printToolCopy.en,
    'word-counter':{title:'Word and character counter',description:'Count words, characters with and without whitespace, and lines in your text.',seoDescription:'Free online word and character counter. Paste text or open a TXT file. Local processing in your browser, no sign-up.',meta:'Words · Characters · Lines'},
    'text-compare':{title:'Text comparison',description:'Compare two versions of text line by line and find added and removed lines.',seoDescription:'Free online text comparison tool. Find line differences without uploading your data to a server.',meta:'Line-by-line diff · TXT'},
  },
} as const;
const ui={
  ru:{text:'Текст',before:'Исходный текст',after:'Изменённый текст',file:'Открыть TXT',clear:'Очистить',run:'Сравнить',words:'Слова',characters:'Символы',withoutSpaces:'Без пробельных символов',lines:'Строки',result:'Результат сравнения',limit:'До 200 000 символов UTF-16 на поле; TXT до 1 МБ. Для сравнения — до 1 000 строк в каждом тексте.',private:'Текст обрабатывается локально и не сохраняется в хранилищах браузера.',faq:'Вопросы и ответы',countQ:'Как считаются символы?',countA:'Счётчик учитывает кодовые точки Unicode, а не визуальные графемы. Переводы строк нормализуются; без пробелов исключаются все пробельные символы.',compareQ:'Как сравниваются тексты?',compareA:'Сравнение выполняется по строкам с учётом регистра и пробелов. Знак плюс обозначает добавление, минус — удаление. Переносы CRLF и LF считаются одинаковыми.'},
  en:{text:'Text',before:'Original text',after:'Modified text',file:'Open TXT',clear:'Clear',run:'Compare',words:'Words',characters:'Characters',withoutSpaces:'Without whitespace',lines:'Lines',result:'Comparison result',limit:'Up to 200,000 UTF-16 code units per field; TXT up to 1 MB. Comparison: up to 1,000 lines per text.',private:'Text is processed locally and is not saved in browser storage.',faq:'Questions and answers',countQ:'How are characters counted?',countA:'The counter counts Unicode code points, not visual graphemes. Line endings are normalized; all whitespace is excluded from the without-whitespace count.',compareQ:'How are texts compared?',compareA:'Comparison is line-based, case-sensitive and whitespace-sensitive. Plus marks additions and minus marks removals. CRLF and LF line endings are treated alike.'}
} as const;
export function textToolFaq(id:TextDocumentId,lang:Lang){
  if(isPrintDocumentId(id))return printToolFaq(id,lang);
  const l=ui[lang],counter=id==='word-counter';
  return [[counter?l.countQ:l.compareQ,counter?l.countA:l.compareA]] as const;
}
export function renderTextWorkspace(id:TextDocumentId,lang:Lang,base:string){
  if(isPrintDocumentId(id))return renderPrintWorkspace(id,lang,base);
  const t=textToolCopy[lang][id],l=ui[lang],counter=id==='word-counter';
  const field=(key:string,label:string)=>'<div class="text-field"><label for="text-'+key+'">'+esc(label)+'</label><textarea id="text-'+key+'" maxlength="'+MAX_TEXT_LENGTH+'" spellcheck="false" autocomplete="off"></textarea><label for="text-file-'+key+'">'+esc(l.file)+'</label><input id="text-file-'+key+'" type="file" accept=".txt,text/plain"></div>';
  const stats=(['words','characters','withoutSpaces','lines'] as const).map(key=>'<div><dt>'+esc(l[key])+'</dt><dd id="text-stat-'+key+'">0</dd></div>').join('');
  const panel='<div class="doc-panel text-workspace" id="document-workspace" data-document-tool="'+id+'"><p>'+esc(l.limit)+'</p><div class="text-fields">'+field('before',counter?l.text:l.before)+(counter?'':field('after',l.after))+'</div><div class="text-actions">'+(counter?'':'<button class="btn btn--primary" id="text-compare-run" type="button">'+esc(l.run)+'</button>')+'<button class="btn btn--secondary" type="button" id="text-clear">'+esc(l.clear)+'</button></div><p id="text-status" role="status" aria-live="polite"></p>'+(counter?'<dl class="text-stats" aria-live="polite">'+stats+'</dl>':'<h2>'+esc(l.result)+'</h2><ul class="text-diff" id="text-diff"></ul>')+'<noscript><p>'+esc(lang==='ru'?'Необходим JavaScript.':'JavaScript is required.')+'</p></noscript></div>';
  const home=base.slice(0,-1)+directionPath('documents',lang);
  return workspaceHeading(t.title,lang==='ru'?'К документам':'Documents',home,{description:t.description})+'<div class="container doc-tool">'+panel+'<section class="u-faq">'+faqBody(l.faq,textToolFaq(id,lang))+'</section><div class="privacy-bar"><span class="privacy-bar__icon">'+icon('shield')+'</span><p>'+esc(l.private)+'</p></div></div>';
}

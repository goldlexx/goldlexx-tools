// Bounded, intentionally small Markdown subset. Never parses HTML or creates URL-bearing elements.
export const MAX_PRINT_LENGTH=100_000;
export const MAX_PRINT_LINES=5_000;
export type PrintBlock={kind:'paragraph'|'heading'|'ul'|'ol'|'quote'|'code'|'plain';text:string;level?:number;items?:string[]};
export function printBlocks(value:string,markdown:boolean):PrintBlock[]{
 if(value.length>MAX_PRINT_LENGTH||value.includes('\0'))throw new RangeError('text-limit');
 const normalized=value.replace(/\r\n?/g,'\n');
 const lines=normalized.split('\n');
 if(lines.length>MAX_PRINT_LINES)throw new RangeError('line-limit');
 if(!normalized.trim())return [];
 if(!markdown)return [{kind:'plain',text:normalized}];
 const out:PrintBlock[]=[];let paragraph:string[]=[],code:string[]|null=null;
 const flush=()=>{if(paragraph.length){out.push({kind:'paragraph',text:paragraph.join(' ')});paragraph=[];}};
 for(const line of lines){
  if(code!==null){if(/^\s*\x60{3,}\s*$/.test(line)){out.push({kind:'code',text:code.join('\n')});code=null;}else code.push(line);continue;}
  if(/^\s*\x60{3,}[^ \t\x60]*\s*$/.test(line)){flush();code=[];continue;}
  if(!line.trim()){flush();continue;}
  const heading=/^(#{1,6})[ \t]+(.+)$/.exec(line);
  if(heading){flush();out.push({kind:'heading',text:heading[2],level:heading[1].length});continue;}
  const unordered=/^[ \t]*[-+*][ \t]+(.+)$/.exec(line),ordered=/^[ \t]*\d+\.[ \t]+(.+)$/.exec(line);
  if(unordered||ordered){flush();const kind=unordered?'ul':'ol',text=(unordered??ordered)![1],last=out.at(-1);
    if(last?.kind===kind&&last.items)last.items.push(text);else out.push({kind,text:'',items:[text]});continue;}
  const quote=/^>[ \t]?(.*)$/.exec(line);
  if(quote){flush();out.push({kind:'quote',text:quote[1]});continue;}
  paragraph.push(line);
 }
 if(code!==null)out.push({kind:'code',text:code.join('\n')});
 flush();return out;
}
export type InlinePart={kind:'text'|'strong'|'em'|'code';text:string};
export function inlineParts(value:string):InlinePart[]{
 // No links/images, no HTML and no recursive token interpretation.
 const out:InlinePart[]=[];let from=0;
 const pattern=/\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|_([^_\n]+)_/g;
 for(const match of value.matchAll(pattern)){
  const at=match.index??0;if(at>from)out.push({kind:'text',text:value.slice(from,at)});
  out.push({kind:match[1]!==undefined?'code':match[2]!==undefined||match[3]!==undefined?'strong':'em',text:match[1]??match[2]??match[3]??match[4]??match[5]??''});
  from=at+match[0].length;
  if(out.length>=10000){out.push({kind:'text',text:value.slice(from)});return out;}
 }
 if(from<value.length)out.push({kind:'text',text:value.slice(from)});return out;
}

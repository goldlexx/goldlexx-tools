// Pure text operations. No DOM, network, persistence or external dependency.
export const MAX_TEXT_LENGTH=200_000;
export const MAX_TEXT_FILE_BYTES=1_000_000;
export const MAX_DIFF_LINES=1_000;
function lines(value:string):string[] { return value===''?[]:value.replace(/\r\n?/g,'\n').split('\n'); }
export function countText(value:string,lang:'ru'|'en'){
  if(value.length>MAX_TEXT_LENGTH)throw new RangeError('text-limit');
  const normalized=value.replace(/\r\n?/g,'\n');
  const words=typeof Intl.Segmenter==='function'
    ? Array.from(new Intl.Segmenter(lang,{granularity:'word'}).segment(normalized)).filter(x=>x.isWordLike).length
    : (normalized.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)??[]).length;
  return {words,characters:Array.from(normalized).length,withoutSpaces:Array.from(normalized.replace(/\s/gu,'')).length,lines:lines(normalized).length};
}
export type DiffKind='same'|'add'|'remove';
export type DiffLine={kind:DiffKind;text:string};
export function compareText(before:string,after:string):DiffLine[]{
  if(before.length>MAX_TEXT_LENGTH||after.length>MAX_TEXT_LENGTH)throw new RangeError('text-limit');
  const a=lines(before),b=lines(after);
  if(a.length>MAX_DIFF_LINES||b.length>MAX_DIFF_LINES)throw new RangeError('line-limit');
  const stride=b.length+1,dp=new Uint16Array((a.length+1)*stride);
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
    dp[i*stride+j]=a[i]===b[j]?1+dp[(i+1)*stride+j+1]!:Math.max(dp[(i+1)*stride+j]!,dp[i*stride+j+1]!);
  const result:DiffLine[]=[];let i=0,j=0;
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j]){result.push({kind:'same',text:a[i++]!});j++;}
    else if(i<a.length&&(j===b.length||dp[(i+1)*stride+j]!>=dp[i*stride+j+1]!))result.push({kind:'remove',text:a[i++]!});
    else result.push({kind:'add',text:b[j++]!});
  }
  return result;
}

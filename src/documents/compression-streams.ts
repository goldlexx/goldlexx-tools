import { DocumentError, MiB } from './contracts.ts';
import type { Qpdf } from './qpdf-operations.ts';

type Json = null | boolean | number | string | Json[] | {[key:string]:Json};
type Dict = {[key:string]:Json};
type Entry = { digest:string; dict:Dict };
// Emscripten's pinned MEMFS backend uses FS.write for QPDF's file writes. Bound
// scratch *during* decode, not just after stat(): encoded /Length is not a bound.
type Write = (s:{path:string}, buf:Uint8Array, off:number, len:number, pos?:number, own?:boolean)=>number;
const maxSingle=18*MiB, maxLedger=96*MiB, maxBatch=2*MiB, maxRefs=32;
const asDict=(v:Json|undefined):Dict=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v:{};
const ref=/^\d+ \d+ R$/;
const fail=():never=>{throw new DocumentError('verification-failed');};
const limit=():never=>{throw new DocumentError('result-limit');};
export function compressionStreams(
  q:Qpdf, objects:Dict, file:string, readJson:(args:string[])=>Dict,
  hash:(data:Uint8Array<ArrayBuffer>)=>Promise<string>, advance:(n:number)=>void,
){
  const fs=q.FS as typeof q.FS & {write:Write};
  const known=new Map<string,Entry>(), explored=new Set<string>();
  let ledger=0;
  const prefix='/job/snapshot';
  async function extract(refs:string[]):Promise<void>{
    if(!refs.length)return;
    const paths=refs.map(r=>prefix+'-'+r.split(' ')[0]);
    if(new Set(paths).size!==paths.length)return fail();
    const expected=new Set(paths), sizes=new Map<string,number>(), write=fs.write;
    if(typeof write!=='function')return fail();
    const batchCap=refs.length===1?maxSingle:maxBatch;
    let retained=0, oversized=false, split=false;
    let parsed:Dict|undefined;
    // If a group expands beyond its scratch budget, sink subsequent writes and
    // finish the native call normally; discard *all* its files, retry smaller
    // groups. Never hash a truncated stream. Only synthetic scratch paths match.
    fs.write=function(s,buf,off,len,pos,own){
      if(expected.has(s.path)){
        const before=sizes.get(s.path)??0, end=(pos??before)+len;
        const growth=Math.max(0,end-before);
        sizes.set(s.path,Math.max(end,before));
        retained+=growth;
        if(end>maxSingle)oversized=true;
        if(retained>batchCap)split=true;
        if(oversized||split)return len;
      }
      return write.call(fs,s,buf,off,len,pos,own);
    };
    try{
      try{
        parsed=readJson(['--json','--json-key=qpdf',...refs.map(r=>'--json-object='+r.split(' ',2).join(',')),
          '--decode-level=generalized','--json-stream-data=file','--json-stream-prefix='+prefix,file]);
      }finally{fs.write=write;}
      if(oversized)return limit();
      if(!split){
        const records=asDict(Array.isArray(parsed.qpdf)?parsed.qpdf[1]:undefined);
        for(let i=0;i<refs.length;i++){
          const r=refs[i],path=paths[i],s=asDict(asDict(records['obj:'+r]).stream);
          if(s.datafile!==path||!fs.analyzePath(path).exists)return fail();
          const size=fs.stat(path).size;
          // Cross-check the pinned backend: do not accept data bypassing the meter.
          if(size!==(sizes.get(path)??0))return fail();
          const encoded=Math.ceil(size/3)*4;
          ledger+=encoded;if(size>maxSingle||ledger>maxLedger)return limit();
          const bytes=fs.readFile(path);fs.unlink(path);
          known.set(r,{digest:await hash(bytes),dict:asDict(s.dict)});
        }
        advance(known.size);return;
      }
    }finally{for(const path of paths)if(fs.analyzePath(path).exists)fs.unlink(path);}
    if(refs.length===1)return limit();
    const mid=Math.ceil(refs.length/2);
    await extract(refs.slice(0,mid));await extract(refs.slice(mid));
  }
  // Inspect the reachable non-stream frontier, never all file objects. Stop at
  // streams: nested references come from QPDF's *decoded* stream dictionary.
  // This is only a read-ahead plan; snapshot() still canonicalizes its original
  // graph in stable DFS order, independent of how streams were grouped.
  async function prefetch(values:Json[]){
    const pending=new Set<string>();
    function visit(v:Json,depth:number){
      if(depth>96)throw new DocumentError('unsafe-structure');
      if(typeof v==='string'&&ref.test(v)){
        if(explored.has(v))return;
        if(explored.size>=10000)throw new DocumentError('unsafe-structure');
        explored.add(v);const obj=asDict(objects['obj:'+v]);
        if(obj.stream){if(!known.has(v))pending.add(v);return;}
        if(!('value' in obj))return fail();
        visit(obj.value,depth+1);
      }else if(Array.isArray(v)){for(const x of v)visit(x,depth+1);}
      else if(v&&typeof v==='object'){for(const k of Object.keys(v).sort())visit(v[k],depth+1);}
    }
    for(const v of values)visit(v,0);
    const group:string[]=[];let estimate=0;
    for(const r of pending){
      const len=asDict(asDict(asDict(objects['obj:'+r]).stream).dict)['/Length'];
      const bytes=typeof len==='number'&&Number.isSafeInteger(len)&&len>=0?len:maxBatch;
      if(group.length&&(group.length>=maxRefs||estimate+bytes>maxBatch)){await extract(group.splice(0));estimate=0;}
      group.push(r);estimate+=bytes;
    }
    await extract(group);
  }
  return {prefetch, get:(r:string):Entry=>known.get(r)??fail()};
}

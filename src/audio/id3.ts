// ID3v2.3/2.4 editor. MPEG audio and untouched frames are copied verbatim.
// Unsupported tag features are rejected rather than silently destroying metadata.
export const metadataMaxBytes=128*1024*1024, coverMaxBytes=5*1024*1024;
const tagMaxBytes=16*1024*1024;
const keys=['title','artist','album','year','track','genre'] as const;
export type MetadataKey=typeof keys[number];
export type MetadataFields=Record<MetadataKey,string>;
export type Cover={mime:'image/jpeg'|'image/png';bytes:Uint8Array};
type Frame={id:string;raw:Uint8Array;payload:Uint8Array};
export type Mp3Metadata={version:3|4;fields:MetadataFields;cover:Cover|null;frames:Frame[];audioOffset:number;legacy:boolean};
const enc=new TextEncoder();
const latin=(b:Uint8Array)=>Array.from(b,n=>String.fromCharCode(n)).join('');
const sync=(b:Uint8Array,o:number)=>{
  if(o+4>b.length||b.subarray(o,o+4).some(n=>n>127))throw new Error('invalid-tag');
  return b[o]*2097152+b[o+1]*16384+b[o+2]*128+b[o+3];
};
const syncBytes=(n:number)=>new Uint8Array([(n>>>21)&127,(n>>>14)&127,(n>>>7)&127,n&127]);
const uint=(b:Uint8Array,o:number)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(o);
const concat=(parts:Uint8Array[])=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;};
const ids=(v:3|4):Record<MetadataKey,string>=>({title:'TIT2',artist:'TPE1',album:'TALB',year:v===3?'TYER':'TDRC',track:'TRCK',genre:'TCON'});
function decodeText(b:Uint8Array):string{
  if(!b.length)return '';
  const type=b[0],value=b.subarray(1);
  let result:string;
  if(type===0)result=latin(value);
  else if(type===1){const be=value[0]===254&&value[1]===255,le=value[0]===255&&value[1]===254;if(!be&&!le)throw new Error('unsupported-tag');result=new TextDecoder(be?'utf-16be':'utf-16le').decode(value.subarray(2));}
  else if(type===2)result=new TextDecoder('utf-16be').decode(value);
  else if(type===3)result=new TextDecoder().decode(value);
  else throw new Error('unsupported-tag');
  return result.replace(/\0+$/g,'').replace(/\0/g,' / ');
}
function picture(b:Uint8Array):{type:number;cover:Cover|null}{
  const m=b.indexOf(0,1);if(m<0||m+2>=b.length)throw new Error('invalid-tag');
  const mime=latin(b.subarray(1,m)).toLowerCase(),type=b[m+1];
  let p=m+2;
  if(b[0]===1||b[0]===2){while(p+1<b.length&&(b[p]!==0||b[p+1]!==0))p+=2;p+=2;}
  else if(b[0]===0||b[0]===3){const end=b.indexOf(0,p);if(end<0)throw new Error('invalid-tag');p=end+1;}
  else throw new Error('unsupported-tag');
  if(p>=b.length)throw new Error('invalid-tag');
  const bytes=b.subarray(p);
  return {type,cover:(mime==='image/jpeg'||mime==='image/png')&&bytes.length<=coverMaxBytes&&imageMime(bytes)===mime?{mime,bytes}:null};
}
export function imageMime(bytes:Uint8Array):Cover['mime']|null{
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return 'image/png';
  return null;
}
function mpegLength(b:Uint8Array,o:number):number{
  if(o+4>b.length||b[o]!==255||(b[o+1]&224)!==224)return 0;
  const version=(b[o+1]>>3)&3,layer=(b[o+1]>>1)&3,index=b[o+2]>>4,sr=(b[o+2]>>2)&3;
  if(version===1||layer!==1||!index||index===15||sr===3)return 0;
  const rates=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  const rate=[44100,48000,32000][sr]/(version===3?1:version===2?2:4);
  return Math.floor((version===3?144:72)*rates[index]*1000/rate)+((b[o+2]>>1)&1);
}
export function hasMpegAudio(b:Uint8Array):boolean{
  for(let o=0;o<Math.min(4096,b.length-4);o++){
    const n=mpegLength(b,o);
    if(n&&mpegLength(b,o+n))return true;
  }
  return false;
}
export async function readMp3Metadata(file:Blob):Promise<Mp3Metadata>{
  if(file.size<8||file.size>metadataMaxBytes)throw new Error('invalid-file');
  const head=new Uint8Array(await file.slice(0,10).arrayBuffer());
  let version:3|4=3,audioOffset=0;
  const fields:MetadataFields={title:'',artist:'',album:'',year:'',track:'',genre:''};
  const frames:Frame[]=[];let cover:Cover|null=null;
  if(latin(head.subarray(0,3))==='ID3'){
    if((head[3]!==3&&head[3]!==4)||head[5]!==0||head[4]!==0)throw new Error('unsupported-tag');
    version=head[3];const length=sync(head,6);
    audioOffset=10+length;if(length>tagMaxBytes||audioOffset>=file.size)throw new Error('invalid-tag');
    const data=new Uint8Array(await file.slice(10,audioOffset).arrayBuffer());
    let o=0;const map=ids(version);
    while(o<data.length&&data[o]!==0){
      if(o+10>data.length)throw new Error('invalid-tag');
      const id=latin(data.subarray(o,o+4)),size=version===4?sync(data,o+4):uint(data,o+4);
      if(!/^[A-Z0-9]{4}$/.test(id)||!size||o+10+size>data.length)throw new Error('invalid-tag');
      if(data[o+8]||data[o+9])throw new Error('unsupported-tag');
      const raw=data.subarray(o,o+10+size),payload=raw.subarray(10);
      frames.push({id,raw,payload});
      for(const key of keys)if(id===map[key]&&!fields[key])fields[key]=decodeText(payload);
      if(id==='APIC'){const p=picture(payload);if(p.type===3&&p.cover&&!cover)cover=p.cover;}
      o+=10+size;
    }
    if(data.subarray(o).some(n=>n!==0))throw new Error('invalid-tag');
  }
  if(!hasMpegAudio(new Uint8Array(await file.slice(audioOffset,audioOffset+8192).arrayBuffer())))throw new Error('invalid-file');
  const tail=new Uint8Array(await file.slice(Math.max(audioOffset,file.size-128)).arrayBuffer());
  const legacy=tail.length===128&&latin(tail.subarray(0,3))==='TAG';
  if(legacy){
    const read=(a:number,b:number)=>latin(tail.subarray(a,b)).replace(/\0+$/g,'').trim();
    if(!fields.title)fields.title=read(3,33);if(!fields.artist)fields.artist=read(33,63);
    if(!fields.album)fields.album=read(63,93);if(!fields.year)fields.year=read(93,97);
    if(!fields.track&&tail[125]===0&&tail[126])fields.track=String(tail[126]);
  }
  return {version,fields,cover,frames,audioOffset,legacy};
}
function textPayload(value:string,version:3|4){
  if(version===4)return concat([new Uint8Array([3]),enc.encode(value)]);
  const b=new Uint8Array(3+value.length*2);b.set([1,255,254]);
  const view=new DataView(b.buffer);for(let i=0;i<value.length;i++)view.setUint16(3+i*2,value.charCodeAt(i),true);return b;
}
function frame(id:string,payload:Uint8Array,version:3|4){
  const size=version===4?syncBytes(payload.length):new Uint8Array(4);
  if(version===3)new DataView(size.buffer).setUint32(0,payload.length);
  return concat([enc.encode(id),size,new Uint8Array(2),payload]);
}
export function writeMp3Metadata(file:Blob,original:Mp3Metadata,fields:MetadataFields,cover:Cover|null|undefined):Blob{
  const map=ids(original.version);
  const changed=new Set(keys.filter(key=>fields[key]!==original.fields[key]));
  if(!changed.size&&cover===undefined)return file.slice(0,file.size,'audio/mpeg');
  const changedIds=new Set([...changed].map(key=>map[key]));
  const parts:Uint8Array[]=original.frames.filter(f=>!changedIds.has(f.id)&&!(f.id==='APIC'&&cover!==undefined&&picture(f.payload).type===3)).map(f=>f.raw);
  for(const key of keys){
    // Leave original encoding, duplicate frames and multi-value separators intact.
    if(!changed.has(key)&&original.frames.some(f=>f.id===map[key]))continue;
    const value=fields[key].trim();
    if(value.length>1024||value.includes('\0'))throw new Error('invalid-field');
    if(value)parts.push(frame(map[key],textPayload(value,original.version),original.version));
  }
  if(cover){if(cover.bytes.length>coverMaxBytes||imageMime(cover.bytes)!==cover.mime)throw new Error('invalid-cover');
    parts.push(frame('APIC',concat([new Uint8Array([0]),enc.encode(cover.mime),new Uint8Array([0,3,0]),cover.bytes]),original.version));
  }
  const bytes=parts.reduce((sum,p)=>sum+p.length,0);
  if(bytes>tagMaxBytes)throw new Error('invalid-tag');
  const header=concat([enc.encode('ID3'),new Uint8Array([original.version,0,0]),syncBytes(bytes)]);
  // Keep the MPEG stream byte for byte; remove obsolete ID3v1 only after explicit UI disclosure.
  const end=original.legacy?file.size-128:file.size;
  return new Blob([header.buffer as ArrayBuffer,...parts.map(p=>p as Uint8Array<ArrayBuffer>),file.slice(original.audioOffset,end)],{type:'audio/mpeg'});
}

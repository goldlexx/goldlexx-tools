export type Overlay = { kind: 'subtitles'; file?: File; offset: number } |
  { kind: 'watermark'; file?: File; text: string; position: string; scale: number; opacity: number };

function check(test: unknown): asserts test {
  if (!test) throw new Error('Invalid overlay');
}

async function parse(o: Extract<Overlay, {kind:'subtitles'}>) {
  check(o.file && o.file.size <= 262144 && /\.(srt|vtt)$/i.test(o.file.name) && Number.isFinite(o.offset) && Math.abs(o.offset)<=60);
  const vtt = /\.vtt$/i.test(o.file.name);
  const blocks = new TextDecoder('utf-8',{fatal:true}).decode(await o.file.arrayBuffer()).replace(/\r\n?/g,'\n').trim().split(/\n{2,}/);
  if (vtt) check(blocks.shift()==='WEBVTT');
  check(blocks.length && blocks.length <= 2000);
  function time(s:string) {
    check((vtt ? /^(?:\d\d:)?[0-5]\d:[0-5]\d\.\d{3}$/ : /^\d\d:[0-5]\d:[0-5]\d,\d{3}$/).test(s));
    return Math.round((s.replace(',','.').split(':').reduce((n,t)=>n*60+Number(t),0)+o.offset)*1000);
  }
  let prev=-Infinity;
  return blocks.map(block=>{
    const lines=block.split('\n');
    if (/^\d+$/.test(lines[0])) lines.shift();
    const parts=lines.shift()?.split(/[ \t]+-->[ \t]+/);
    check(parts?.length===2);
    const start=time(parts[0]),end=time(parts[1]);
    check(start>=prev && end>start && lines.length && lines.length<=3 &&
      lines.every(l=>l.trim() && l.length<=64 && !/[<>\x00-\x1f]/.test(l)));
    prev=start;
    return {start,end,lines};
  });
}

// Read dimensions before allocating decoded raster memory.
async function logo(file:File) {
  check(file.size<=4194304);
  const d=new DataView(await file.arrayBuffer());
  let w=0,h=0,type='';
  if (d.getUint32(0)===0x89504e47 && d.getUint32(4)===0x0d0a1a0a && d.getUint32(12)===0x49484452) {
    type='image/png'; w=d.getUint32(16); h=d.getUint32(20);
    for(let i=8;i+8<=d.byteLength;i+=12+d.getUint32(i)) {
      check(d.getUint32(i+4)!==0x6163544c);
      if(d.getUint32(i+4)===0x49444154) break;
    }
  } else if(d.getUint16(0)===0xffd8) {
    type='image/jpeg';
    for(let i=2;i+4<=d.byteLength;i+=2+d.getUint16(i+2)){
      check(d.getUint8(i)===255 && d.getUint16(i+2)>=2);
      const marker=d.getUint8(i+1);
      if ([192,193,194].includes(marker)) { h=d.getUint16(i+5); w=d.getUint16(i+7); break; }
      check(marker!==218);
    }
  }
  check(w && h && w<=2048 && h<=2048);
  return createImageBitmap(file.slice(0,file.size,type));
}

export async function prepareOverlay(o: Overlay, videoEnd = Infinity) {
  // Export and preview use presentation time in seconds. Keep cue boundaries in ms.
  const cues = o.kind === 'subtitles' ? (await parse(o))
    .map(cue => ({ ...cue, start: Math.max(0, cue.start), end: Math.min(videoEnd * 1000, cue.end) }))
    .filter(cue => cue.end > cue.start) : [];
  // Ends need not be monotonic: a short nested cue can end before a long one.
  const latestEnd: number[] = [];
  for (const cue of cues) latestEnd.push(Math.max(latestEnd.at(-1) ?? 0, cue.end));
  if(o.kind==='watermark') check((o.file || (o.text.trim() && o.text.length<=48)) &&
    ['tl','tr','bl','br','center'].includes(o.position) && o.scale>=5 && o.scale<=60 && o.opacity>=5 && o.opacity<=100);
  const image=o.kind==='watermark' && o.file?await logo(o.file):undefined;
  let painted = false;
  return {
    close:()=>image?.close(),
    hasCues: cues.length > 0,
    complete: () => o.kind !== 'subtitles' || painted,
    draw(x:CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D, t: number, duration = 0) {
      const {width:w,height:h}=x.canvas;
      const ms = t * 1000;
      x.save();
      x.fillStyle='white'; x.strokeStyle='black'; x.textBaseline='middle'; x.lineJoin='round';
      if(o.kind==='subtitles'){
        let a = 0, b = cues.length;
        while (a < b) {
          const m = (a + b) >> 1;
          if (latestEnd[m] <= ms) a = m + 1;
          else b = m;
        }
        const lines: string[] = [];
        const frameEnd = ms + duration * 1000;
        for (let i = a; i < cues.length; i++) {
          const cue = cues[i];
          if (cue.start > ms && cue.start >= frameEnd) break;
          // Regular cues use [start,end). Show sub-frame cues on the frame
          // containing the entire cue, rather than losing them between two PTS.
          if (cue.end > ms && (cue.start <= ms || cue.end <= frameEnd)) {
            lines.push(...cue.lines);
            if (lines.length > 6) { x.restore(); return false; }
          }
        }
        if (lines.length) {
          painted = true;
          const f=Math.min(h*.072,w*.07);
          x.font='bold '+f+'px sans-serif'; x.lineWidth=f*.16; x.textAlign='center';
          lines.forEach((s,i,lines)=>{
            const y=h*.90-(lines.length-1-i)*1.25*f;
            x.strokeText(s,w/2,y,w*.92); x.fillText(s,w/2,y,w*.92);
          });
        }
      } else {
        x.globalAlpha=o.opacity/100;
        const max=w*o.scale/100;
        x.font='bold 100px sans-serif';
        const ratio=image?image.width/image.height:x.measureText(o.text).width/100;
        const height=Math.min(h*.45,max/Math.max(.1,ratio)),width=height*ratio;
        const p=o.position,left=p==='center'?(w-width)/2:p.endsWith('l')?w*.04:w*.96-width;
        const top=p==='center'?(h-height)/2:p.startsWith('t')?h*.05:h*.95-height;
        if(image)x.drawImage(image,left,top,width,height);
        else {
          x.font='bold '+height+'px sans-serif'; x.lineWidth=height*.1;
          x.strokeText(o.text,left,top+height/2,width); x.fillText(o.text,left,top+height/2,width);
        }
      }
      x.restore();
      return true;
    }
  };
}

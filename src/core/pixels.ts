import { buildZipBlob } from './zip.ts';

export function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b ? resolve(b) : reject(new Error('PNG')), 'image/png'));
}

export function fit(source: CanvasImageSource, width:number, height:number, side:number) {
  const c=document.createElement('canvas');
  c.width=c.height=side;
  const ctx=c.getContext('2d')!;
  const scale=side/Math.max(width,height);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,(side-width*scale)/2,(side-height*scale)/2,width*scale,height*scale);
  return c;
}

export async function faviconKit(source: HTMLCanvasElement) {
  const sizes=[16,32,48,180,192,512];
  const entries=await Promise.all(sizes.map(async size=>({
    name:'favicon-'+size+'.png', blob:await png(fit(source,source.width,source.height,size)),
  })));
  // ICONDIR followed by three ICONDIRENTRY structures with PNG payloads.
  const table=new DataView(new ArrayBuffer(6+3*16));
  table.setUint16(2,1,true);
  table.setUint16(4,3,true);
  const frames=entries.slice(0,3).map(e=>e.blob);
  let offset=table.byteLength;
  frames.forEach((frame,i)=>{
    const p=6+i*16;
    table.setUint8(p,sizes[i]);
    table.setUint8(p+1,sizes[i]);
    table.setUint16(p+4,1,true);
    table.setUint16(p+6,32,true);
    table.setUint32(p+8,frame.size,true);
    table.setUint32(p+12,offset,true);
    offset+=frame.size;
  });
  entries.push({name:'favicon.ico',blob:new Blob([table,...frames],{type:'image/x-icon'})});
  return buildZipBlob(entries);
}

// Apply a separable box or tiled average, weighting colour by opacity.
export function effect({data,width,height}:ImageData, radius:number, mosaic:boolean) {
  const line=new Uint8ClampedArray(Math.max(width,height)*4);
  function pass(lines:number,length:number,stride:number,step:number) {
    for(let i=0;i<lines;i++){
      const base=i*step;
      let r=0,g=0,b=0,a=0,left=0,right=0;
      function accumulate(index:number,sign:number){
        const p=base+index*stride, weight=data[p+3]*sign;
        r+=data[p]*weight; g+=data[p+1]*weight; b+=data[p+2]*weight; a+=weight;
      }
      for(let j=0;j<length;j++){
        const start=mosaic ? j-j%radius : Math.max(0,j-radius);
        const end=Math.min(length,mosaic ? start+radius : j+radius+1);
        while(left<start) accumulate(left++,-1);
        while(right<end) accumulate(right++,1);
        const k=j*4;
        line[k]=r/(a||1); line[k+1]=g/(a||1); line[k+2]=b/(a||1);
        line[k+3]=a/(right-left);
      }
      for(let j=0;j<length;j++){
        const p=base+j*stride;
        for(let c=0;c<4;c++) data[p+c]=line[j*4+c];
      }
    }
  }
  pass(height,width,4,width*4);
  pass(width,height,width*4,4);
}

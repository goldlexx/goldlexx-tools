// Peak-based 10 ms windows. Preserve brief pauses and 50 ms at each edge of longer ones.
export function validSilenceOptions(thresholdDb:number,minPauseSeconds:number){
  return Number.isFinite(thresholdDb)&&thresholdDb>=-80&&thresholdDb<=-15&&Number.isFinite(minPauseSeconds)&&minPauseSeconds>=0.2&&minPauseSeconds<=5;
}
export class SilenceRemover {
  private window:Float32Array;
  private used=0;
  private quiet:Float32Array[]=[];
  private long=false;
  private readonly threshold:number;
  private readonly minWindows:number;
  private readonly channels:number;
  private readonly edgeWindows=5;
  constructor(rate:number,channels:number,thresholdDb:number,minPauseSeconds:number){
    if(!validSilenceOptions(thresholdDb,minPauseSeconds)||![44100,48000].includes(rate)||![1,2].includes(channels))throw new RangeError('Invalid silence settings');
    this.channels=channels;
    this.window=new Float32Array(Math.round(rate*.01)*channels);
    this.threshold=10**(thresholdDb/20);
    this.minWindows=Math.ceil(minPauseSeconds*rate/(this.window.length/channels));
  }
  private accept(block:Float32Array,out:Float32Array[]){
    let peak=0;for(const x of block)peak=Math.max(peak,Math.abs(x));
    if(peak<=this.threshold){
      this.quiet.push(block);
      if(!this.long&&this.quiet.length>=this.minWindows){
        out.push(...this.quiet.slice(0,this.edgeWindows));
        this.quiet=this.quiet.slice(-this.edgeWindows);
        this.long=true;
      }else if(this.long&&this.quiet.length>this.edgeWindows)this.quiet.shift();
    }else{
      out.push(...this.quiet,block);this.quiet=[];this.long=false;
    }
  }
  private join(blocks:Float32Array[]){
    const data=new Float32Array(blocks.reduce((n,b)=>n+b.length,0));
    let offset=0;for(const b of blocks){data.set(b,offset);offset+=b.length;}return data;
  }
  push(data:Float32Array){
    if(data.length%this.channels)throw new RangeError('Unaligned audio');
    const out:Float32Array[]=[];
    for(let i=0;i<data.length;){
      const count=Math.min(this.window.length-this.used,data.length-i);
      this.window.set(data.subarray(i,i+count),this.used);this.used+=count;i+=count;
      if(this.used===this.window.length){this.accept(this.window.slice(),out);this.used=0;}
    }
    return this.join(out);
  }
  finish(){
    const out:Float32Array[]=[];
    // A partial window is never used to qualify a pause as long.
    if(this.used){
      const tail=this.window.slice(0,this.used);let peak=0;for(const x of tail)peak=Math.max(peak,Math.abs(x));
      if(this.long&&peak<=this.threshold){
        out.push(...this.quiet,tail);this.quiet=[];
      }else{out.push(...this.quiet,tail);this.quiet=[];}
    }else out.push(...this.quiet);
    this.quiet=[];this.used=0;this.long=false;
    return this.join(out);
  }
}

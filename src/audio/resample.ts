// Streaming windowed-sinc rate conversion. Bounded chunks; independent channel samples.
// Inputs are contiguous interleaved Float32 frames. Output length is rounded once, at EOF.
const radius=32, blockFrames=2048;
function gcd(a:number,b:number):number{while(b){const t=a%b;a=b;b=t;}return a;}
export class StreamingResampler{
  private pending=new Float32Array(0);
  private start=0;
  private total=0;
  private written=0;
  private finished=false;
  private readonly cutoff:number;
  private readonly phases:Float64Array;
  private readonly phaseCount:number;
  private readonly divisor:number;
  readonly inputRate:number;
  readonly outputRate:number;
  readonly channels:number;
  constructor(inputRate:number,outputRate:number,channels:number){
    this.inputRate=inputRate;this.outputRate=outputRate;this.channels=channels;
    if(!Number.isInteger(inputRate)||!Number.isInteger(outputRate)||inputRate<8000||inputRate>96000||outputRate<8000||outputRate>96000||![1,2].includes(channels))throw new RangeError('Invalid rate');
    this.divisor=gcd(inputRate,outputRate);
    this.phaseCount=outputRate/this.divisor;
    this.cutoff=Math.min(1,outputRate/inputRate)*.94;
    if(this.phaseCount>2048)throw new RangeError('Unsupported rate ratio');
    this.phases=new Float64Array(this.phaseCount*radius*2);
    for(let p=0;p<this.phaseCount;p++){
      let sum=0;const offset=p*radius*2,fraction=p/this.phaseCount;
      for(let t=0;t<radius*2;t++){
        const distance=fraction-(t-radius+1),x=distance*this.cutoff;
        const window=Math.abs(distance)<radius?.5+.5*Math.cos(Math.PI*distance/radius):0;
        const weight=this.cutoff*(Math.abs(x)<1e-12?1:Math.sin(Math.PI*x)/(Math.PI*x))*window;
        this.phases[offset+t]=weight;sum+=weight;
      }
      for(let t=0;t<radius*2;t++)this.phases[offset+t]/=sum;
    }
  }
  get retainedFrames(){return this.pending.length/this.channels;}
  *push(data:Float32Array):Generator<Float32Array>{
    if(this.finished||data.length%this.channels)throw new RangeError('Invalid stream');
    for(let offset=0;offset<data.length;offset+=blockFrames*this.channels){
      const chunk=data.subarray(offset,offset+blockFrames*this.channels);
      const combined=new Float32Array(this.pending.length+chunk.length);
      combined.set(this.pending);combined.set(chunk,this.pending.length);
      this.pending=combined;this.total+=chunk.length/this.channels;
      yield* this.drain(false);
    }
  }
  *finish():Generator<Float32Array>{
    if(this.finished)return;this.finished=true;
    if(this.total)yield* this.drain(true);
    this.pending=new Float32Array(0);
  }
  private *drain(final:boolean):Generator<Float32Array>{
    const target=final?Math.round(this.total*this.outputRate/this.inputRate):Infinity;
    let chunk=new Float32Array(blockFrames*this.channels),count=0;
    while(this.written<target){
      const numerator=this.written*this.inputRate;
      const center=Math.floor(numerator/this.outputRate);
      if(!final&&center+radius>=this.total)break;
      const phase=(numerator%this.outputRate)/this.divisor,base=phase*radius*2;
      for(let ch=0;ch<this.channels;ch++){
        let sum=0;
        for(let t=0;t<radius*2;t++){
          const index=Math.max(0,Math.min(this.total-1,center+t-radius+1))-this.start;
          if(index<0||index>=this.retainedFrames)throw Error('Resampler history missing');
          sum+=this.pending[index*this.channels+ch]*this.phases[base+t];
        }
        chunk[count*this.channels+ch]=Math.max(-1,Math.min(1,sum));
      }
      count++;this.written++;
      if(count===blockFrames){yield chunk;chunk=new Float32Array(blockFrames*this.channels);count=0;}
    }
    if(count)yield chunk.slice(0,count*this.channels);
    const keep=Math.max(0,Math.floor(this.written*this.inputRate/this.outputRate)-radius-1);
    const drop=Math.min(this.retainedFrames,Math.max(0,keep-this.start));
    if(drop){this.pending=this.pending.slice(drop*this.channels);this.start+=drop;}
  }
}
export function encodedSampleRate(format:'wav'|'flac'|'mp3'|'opus'|'m4a',rate:number){
  if(format==='wav'||format==='flac')return rate;
  if(format==='opus')return 48000;
  return rate===44100||rate===48000?rate:48000;
}

import createRnnoise, { type RNNoiseModule } from './vendor/rnnoise.js';
import wasmUrl from './vendor/rnnoise.wasm?url';

const FRAME=480;
export class SpeechDenoiser {
  private states:number[]=[];
  private ptr=0;
  private used=0;
  private pending:Float32Array;
  private previous:Float32Array|undefined;
  private previousFrames=0;
  private closed=false;
  private constructor(private module:RNNoiseModule,private channels:number,private strength:number){
    this.pending=new Float32Array(FRAME*channels);
    try{
      this.ptr=module._malloc(FRAME*4);
      if(!this.ptr)throw new Error('RNNoise allocation failed');
      for(let c=0;c<channels;c++){
        const state=module._rnnoise_create(0);
        if(!state)throw new Error('RNNoise state allocation failed');
        this.states.push(state);
      }
    }catch(error){this.dispose();throw error;}
  }
  static async create(channels:number,strength:number,signal:AbortSignal){
    if(![1,2].includes(channels)||!Number.isFinite(strength)||strength<0||strength>1)throw new RangeError('Invalid noise settings');
    const response=await fetch(wasmUrl,{signal});
    if(!response.ok)throw new Error('RNNoise unavailable');
    const wasmBinary=await response.arrayBuffer();
    signal.throwIfAborted();
    const module=await createRnnoise({wasmBinary});
    signal.throwIfAborted();
    return new SpeechDenoiser(module,channels,strength);
  }
  private process(input:Float32Array,frames:number){
    const previous=this.previous, count=this.previousFrames;
    const out=new Float32Array(count*this.channels);
    for(let c=0;c<this.channels;c++){
      const heap=this.module.HEAPF32, offset=this.ptr/4;
      for(let i=0;i<FRAME;i++)heap[offset+i]=Math.max(-32768,Math.min(32767,input[i*this.channels+c]*32768));
      this.module._rnnoise_process_frame(this.states[c],this.ptr,this.ptr);
      const processed=this.module.HEAPF32;
      if(previous)for(let i=0;i<count;i++){
        const index=i*this.channels+c;
        const wet=processed[offset+i]/32768;
        out[index]=Math.max(-1,Math.min(32767/32768,previous[index]*(1-this.strength)+wet*this.strength));
      }
    }
    this.previous=input.slice();this.previousFrames=frames;
    return out;
  }
  private join(blocks:Float32Array[]){
    const data=new Float32Array(blocks.reduce((n,x)=>n+x.length,0));
    let offset=0;for(const b of blocks){data.set(b,offset);offset+=b.length;}return data;
  }
  push(data:Float32Array){
    if(this.closed||data.length%this.channels)throw new Error('Invalid RNNoise stream');
    const out:Float32Array[]=[];
    for(let i=0;i<data.length;){
      const size=Math.min(this.pending.length-this.used,data.length-i);
      this.pending.set(data.subarray(i,i+size),this.used);this.used+=size;i+=size;
      if(this.used===this.pending.length){out.push(this.process(this.pending,FRAME));this.used=0;}
    }
    return this.join(out);
  }
  finish(){
    if(this.closed)throw new Error('Closed RNNoise stream');
    const out:Float32Array[]=[];
    if(this.used){this.pending.fill(0,this.used);out.push(this.process(this.pending,this.used/this.channels));}
    if(this.previousFrames)out.push(this.process(new Float32Array(this.pending.length),0));
    this.used=0;return this.join(out);
  }
  dispose(){
    if(this.closed)return;this.closed=true;
    for(const state of this.states)this.module._rnnoise_destroy(state);
    this.states=[];if(this.ptr)this.module._free(this.ptr);this.ptr=0;
  }
}

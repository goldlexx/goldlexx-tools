// Five independent peaking bands (RBJ biquad), per-channel streaming state.
export const eqFrequencies=[80,250,1000,4000,12000] as const;
export const eqPresets={flat:[0,0,0,0,0],bass:[8,4,0,0,0],voice:[-4,-2,3,5,0],treble:[0,0,0,4,7]} as const;
export function validEqGains(gains:unknown):gains is number[]{
  return Array.isArray(gains)&&gains.length===5&&gains.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=-12&&v<=12);
}
type Coeff={b0:number;b1:number;b2:number;a1:number;a2:number};
export class AudioEqualizer {
  private filters:{coeff:Coeff;z1:Float64Array;z2:Float64Array}[]=[];
  private channels:number;
  constructor(rate:number,channels:number,gains:number[]){
    this.channels=channels;
    if(![44100,48000].includes(rate)||![1,2].includes(channels)||!validEqGains(gains))throw new RangeError('Invalid EQ settings');
    for(let i=0;i<5;i++){
      if(gains[i]===0)continue;
      const A=10**(gains[i]/40),w=2*Math.PI*eqFrequencies[i]/rate,alpha=Math.sin(w)/(2*.85),cos=Math.cos(w),a0=1+alpha/A;
      this.filters.push({coeff:{b0:(1+alpha*A)/a0,b1:-2*cos/a0,b2:(1-alpha*A)/a0,a1:-2*cos/a0,a2:(1-alpha/A)/a0},z1:new Float64Array(channels),z2:new Float64Array(channels)});
    }
  }
  push(data:Float32Array){
    if(data.length%this.channels)throw new RangeError('Unaligned EQ input');
    if(!this.filters.length)return data;
    for(let i=0;i<data.length;i++){
      let x=data[i];const c=i%this.channels;
      for(const f of this.filters){
        const {b0,b1,b2,a1,a2}=f.coeff;
        const y=b0*x+f.z1[c];
        f.z1[c]=b1*x-a1*y+f.z2[c];f.z2[c]=b2*x-a2*y;x=y;
      }
      // Smooth peak limiting, only above 90% of full scale.
      const peak=Math.abs(x);
      data[i]=peak<=.9?x:Math.sign(x)*(.9+.0999*Math.tanh((peak-.9)/.0999));
    }
    return data;
  }
}

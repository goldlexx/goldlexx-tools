export function splitRanges(duration: number, sampleRate: number, mode: string, value: number): {start:number;end:number}[] {
  const frames=Math.round(duration*sampleRate);
  if(!Number.isSafeInteger(frames)||frames<2||!Number.isFinite(value)||value<=0) return [];
  let cuts:number[];
  if(mode==='count'){
    if(!Number.isInteger(value)||value<2||value>20||value>frames)return [];
    cuts=Array.from({length:value+1},(_,i)=>Math.round(i*frames/value));
  }else if(mode==='duration'){
    const step=Math.round(value*sampleRate);
    if(!Number.isSafeInteger(step)||step<1)return [];
    const count=Math.ceil(frames/step);
    if(count<2||count>20)return [];
    cuts=Array.from({length:count+1},(_,i)=>Math.min(i*step,frames));
  }else return [];
  return cuts.slice(0,-1).map((frame,i)=>({start:frame/sampleRate,end:i===cuts.length-2?duration:cuts[i+1]/sampleRate}));
}

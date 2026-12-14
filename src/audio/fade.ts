// Linear, sample-accurate fades on an interleaved audio block.
export function validFades(fadeIn: number, fadeOut: number, duration: number): boolean {
  return [fadeIn, fadeOut, duration].every(Number.isFinite) &&
    fadeIn >= 0 && fadeOut >= 0 && duration > 0 &&
    fadeIn + fadeOut <= duration + 1e-9;
}
export function applyFades(data: Float32Array, channels: number, offset: number, total: number, fadeIn: number, fadeOut: number): Float32Array {
  if (![1, 2].includes(channels) || data.length % channels ||
      ![offset, total, fadeIn, fadeOut].every(Number.isSafeInteger) ||
      offset < 0 || total < 1 || fadeIn < 0 || fadeOut < 0 ||
      fadeIn + fadeOut > total || offset + data.length / channels > total) {
    throw new RangeError('Invalid fade block');
  }
  for (let frame = 0; frame < data.length / channels; frame++) {
    const position = offset + frame;
    const gainIn = fadeIn > 0 ? Math.min(1, position / Math.max(1, fadeIn - 1)) : 1;
    const gainOut = fadeOut > 0 ? Math.min(1, (total - 1 - position) / Math.max(1, fadeOut - 1)) : 1;
    const gain = Math.min(gainIn, gainOut);
    for (let channel = 0; channel < channels; channel++) data[frame * channels + channel] *= gain;
  }
  return data;
}

export function createFadeProcessor(channels:number,rate:number,total:number,fadeIn:number,fadeOut:number,duration:number) {
  if(!validFades(fadeIn,fadeOut,duration))return null;
  const a=Math.min(total,Math.round(fadeIn*rate));
  const b=Math.min(total-a,Math.round(fadeOut*rate));
  return (data:Float32Array,offset:number)=>applyFades(data,channels,offset,total,a,b);
}

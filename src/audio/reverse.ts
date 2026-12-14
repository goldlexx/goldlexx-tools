// Reverse interleaved frames, never swap the channel order.
export const reverseMaxSeconds=60;
export const reverseMaxBytes=32*1024*1024;
export function reverseFrames(data:Float32Array,channels:number):Float32Array {
  if(![1,2].includes(channels)||data.length%channels)throw new RangeError('Invalid frame layout');
  for(let a=0,b=data.length/channels-1;a<b;a++,b--){
    for(let c=0;c<channels;c++){
      const left=a*channels+c,right=b*channels+c,value=data[left];
      data[left]=data[right];data[right]=value;
    }
  }
  return data;
}

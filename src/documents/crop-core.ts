
export type CropMargins={left:number;right:number;top:number;bottom:number};
export type CropBox={x:number;y:number;width:number;height:number};
export function cropBox(box:CropBox,rotation:number,m:CropMargins):CropBox{
 const {left,right,top,bottom}=m;
 if(![left,right,top,bottom].every(n=>Number.isFinite(n)&&n>=0&&n<=45)||left+right>=90||top+bottom>=90||left+right+top+bottom===0)throw new RangeError('margins');
 if(![box.x,box.y,box.width,box.height].every(Number.isFinite)||box.width<=0||box.height<=0)throw new RangeError('box');
 const r=((rotation%360)+360)%360;
 const map=r===0?[left,right,bottom,top]:r===90?[top,bottom,left,right]:r===180?[right,left,top,bottom]:r===270?[bottom,top,right,left]:null;
 if(!map)throw new RangeError('rotation');
 const [l,h,b,t]=map;
 return {x:box.x+box.width*l/100,y:box.y+box.height*b/100,width:box.width*(1-(l+h)/100),height:box.height*(1-(b+t)/100)};
}

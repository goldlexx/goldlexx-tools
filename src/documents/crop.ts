import {DocumentError} from './contracts.ts';
export function validMargins(m:readonly number[]){
 return Array.isArray(m)&&m.length===4&&m.every(n=>Number.isInteger(n)&&n>=0)&&
 m[0]+m[2]<100&&m[1]+m[3]<100&&m.some(n=>n>0);
}
// Clockwise visual margins T,R,B,L. A clockwise 90° turn maps native top to visual right.
export function cropRect(media:number[],box:number[],rotation:number,m:readonly number[]){
 if(!validMargins(m))throw new DocumentError('invalid-range');
 const [x,y,X,Y]=box;
 if(x<media[0]||y<media[1]||X>media[2]||Y>media[3])throw new DocumentError('unsafe-structure');
 const [t,r,b,l]=m.map((_,i)=>m[(i+rotation/90)%4]);
 const w=(X-x)/100,h=(Y-y)/100;
 const rect=[x+w*l,y+h*b,X-w*r,Y-h*t].map(n=>Number(n.toFixed(7)));
 if(rect[2]-rect[0]<1||rect[3]-rect[1]<1)throw new DocumentError('unsupported');
 return rect;
}

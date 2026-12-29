// P2 approved image filter/feature and JPEG APP2 guards.
export const imageFeatures=['/SMask','/Mask','/Decode','/Intent','/SMaskInData','/Alternates','/OC'];
export function jpegFrame(bytes: Uint8Array) {
  if (bytes[0] !== 255 || bytes[1] !== 216) return;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at++] === 255) {
    while (bytes[at] === 255) at++;
    const marker = bytes[at++];
    if (marker === 218 || marker === 217) return;
    const size = bytes[at] * 256 + bytes[at + 1];
    if (size < 2 || at + size > bytes.length) return;
    if (marker === 192 || marker === 193 || marker === 194) {
      if (size < 8 || bytes[at + 2] !== 8) return;
      return {
        height: bytes[at + 3] * 256 + bytes[at + 4],
        width: bytes[at + 5] * 256 + bytes[at + 6],
        components: bytes[at + 7],
      };
    }
    at += size;
  }
}
export function jpegMarkerGuard(bytes: Uint8Array, onIcc?: (start: number, end: number) => void): string | null {
  if(bytes[0]!==255||bytes[1]!==216)return 'JPEG_STREAM_UNKNOWN';
  let at=2;
  while(at<bytes.length){
    const start=at;
    if(bytes[at++]!==255)return 'JPEG_STREAM_UNKNOWN';
    while(bytes[at]===255)at++;
    const marker=bytes[at++];
    if(marker===218)return null;
    const size=bytes[at]*256+bytes[at+1];
    if(size<2||at+size>bytes.length)return 'JPEG_STREAM_UNKNOWN';
    if(marker===226){
      const signature=String.fromCharCode(...bytes.subarray(at+2,at+14));
      if(signature!=='ICC_PROFILE\0')return 'JPEG_APP2';
      if(!onIcc)return 'JPEG_EMBEDDED_ICC';
      onIcc(start,at+size);
    }
    at+=size;
  }
  return 'JPEG_STREAM_UNKNOWN';
}

export function stripCanvasIcc(bytes: Uint8Array<ArrayBuffer>) {
  const segments: {start:number;end:number}[]=[];
  if(jpegMarkerGuard(bytes,(start,end)=>segments.push({start,end})))return;
  if(!segments.length)return bytes;
  const result=new Uint8Array(bytes.length-segments.reduce((sum,segment)=>sum+segment.end-segment.start,0));
  let from=0,to=0;
  for(const {start,end} of segments){
    result.set(bytes.subarray(from,start),to);
    to+=start-from;
    from=end;
  }
  result.set(bytes.subarray(from),to);
  return result;
}

export function unwrapJpeg(bytes: Uint8Array<ArrayBuffer>, filter?: string): Uint8Array<ArrayBuffer> | undefined {
  if (!filter) return bytes;
  const whitespace = (byte: number) => byte === 0 || byte === 32 || (byte >= 9 && byte <= 13);
  if (filter === '/ASCIIHexDecode') {
    const decoded = new Uint8Array(Math.ceil(bytes.length / 2));
    let at = 0, high = -1;
    for (const byte of bytes) {
      if (whitespace(byte)) continue;
      if (byte === 62) break;
      const digit = byte >= 48 && byte <= 57 ? byte - 48 :
        byte >= 65 && byte <= 70 ? byte - 55 : byte >= 97 && byte <= 102 ? byte - 87 : -1;
      if (digit < 0) return;
      if (high < 0) high = digit;
      else { decoded[at++] = high * 16 + digit; high = -1; }
    }
    if (high >= 0) decoded[at++] = high * 16;
    return decoded.subarray(0, at);
  }
  if (filter !== '/ASCII85Decode') return;
  let zeros = 0;
  for (const byte of bytes) if (byte === 122) zeros++;
  const capacity = Math.ceil((bytes.length - zeros) * 4 / 5) + 4 * zeros;
  if (capacity > 32 * 1024 * 1024) return;
  const decoded = new Uint8Array(capacity);
  let at = bytes[0] === 60 && bytes[1] === 126 ? 2 : 0, length = 0, value = 0, digits = 0;
  for (; at < bytes.length; at++) {
    const byte = bytes[at];
    if (whitespace(byte)) continue;
    if (byte === 126 && bytes[at + 1] === 62) break;
    if (byte === 122 && digits === 0) { length += 4; continue; }
    if (byte < 33 || byte > 117) return;
    value = value * 85 + byte - 33;
    if (++digits === 5) {
      if (value > 0xffffffff) return;
      for (let i = 3; i >= 0; i--) decoded[length++] = value >>> (i * 8);
      value = digits = 0;
    }
  }
  if (digits === 1) return;
  if (digits) {
    for (let i = digits; i < 5; i++) value = value * 85 + 84;
    if (value > 0xffffffff) return;
    for (let i = 0; i < digits - 1; i++) decoded[length++] = value >>> ((3 - i) * 8);
  }
  return decoded.subarray(0, length);
}

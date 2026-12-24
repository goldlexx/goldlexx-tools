// One page with a deterministic /Contents array; no real user data.
// Each independent PDF has matching geometry and valid xref offsets.
import {deflateSync} from 'node:zlib';
export function streamPdf(count,length,flate,mutate=false) {
  const B=x=>Buffer.isBuffer(x)?x:Buffer.from(x);
  const chunks=[B('%PDF-1.7\n')],offsets=[0];let cursor=chunks[0].length;
  function object(id,...parts){
    offsets[id]=cursor;
    for(const piece of [id+' 0 obj\n',...parts,'\nendobj\n']){const part=B(piece);chunks.push(part);cursor+=part.length;}
  }
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << >> /Contents ['+
    Array.from({length:count},(_,i)=>(i+4)+' 0 R').join(' ')+'] >>');
  for(let i=0;i<count;i++){
    const raw=Buffer.alloc(length,32);
    raw.write('q '+(i===count-1&&mutate?'9':'0')+' 0 m '+(i+1)+' 10 l S Q\n');
    const data=flate?deflateSync(raw):raw;
    object(i+4,'<< /Length '+data.length+(flate?' /Filter /FlateDecode':'')+' >>\nstream\n',data,'\nendstream');
  }
  const start=cursor;
  chunks.push(B('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n'));
  return Buffer.concat(chunks);
}

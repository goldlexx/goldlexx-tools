from PIL import Image, PngImagePlugin
from pathlib import Path
import io,zipfile,struct,sys,os
root=Path(os.environ.get('GX_EVIDENCE','qa-results'))/'photo-pixels'
root.mkdir(exist_ok=True,parents=True)
im=Image.new('RGBA',(64,64))
for x in range(64):
 for y in range(64):
  if x>=4:im.putpixel((x,y),(x,y,255*((x+y)%2),255))
meta=PngImagePlugin.PngInfo()
meta.add_text('Comment','PRIVATE')
im.save(root/'sample.png',pnginfo=meta)
if len(sys.argv)==1:sys.exit()
for engine in ['chromium','webkit']:
 for mode in ['blur','tiles']:
  out=Image.open(root/(engine+mode+'.png')).convert('RGBA')
  assert out.size==im.size and 'Comment' not in out.info and 'exif' not in out.info
  changed={(x,y) for x in range(64) for y in range(64) if out.getpixel((x,y))!=im.getpixel((x,y))}
  assert changed=={(x,y) for x in range(10,30) for y in range(11,36)}
  print(engine,mode,len(changed),'changed; outside intact')
 with zipfile.ZipFile(root/(engine+'.zip')) as z:
  assert not z.testzip() and len(z.namelist())==7
  for size in (16,32,48,180,192,512):
   pic=Image.open(io.BytesIO(z.read(f'favicon-{size}.png')))
   assert pic.size==(size,size) and pic.convert('RGBA').getpixel((0,0))[3]<100
  raw=z.read('favicon.ico')
  assert struct.unpack_from('<HHH',raw)==(0,1,3)
  ico=Image.open(io.BytesIO(raw))
  for i,s in enumerate([16,32,48]):
   w,h,_,_,planes,bits,n,p=struct.unpack_from('<BBBBHHII',raw,6+i*16)
   assert (w,h,planes,bits)==(s,s,1,32)
   assert raw[p:p+n]==z.read(f'favicon-{s}.png')
   assert ico.ico.getimage((s,s)).size==(s,s)
  (root/(engine+'.ico')).write_bytes(raw)
  print(engine,'6 PNG, 3 ICO frames, ZIP verified')

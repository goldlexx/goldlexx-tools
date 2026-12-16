from pathlib import Path
import random,sys
from PIL import Image,ImageCms,ImageOps,ImageChops,ImageStat
d=Path('qa-results/stage1-photo')
d.mkdir(parents=True,exist_ok=True)
if len(sys.argv)==1:
    im=Image.frombytes('RGB',(256,192),random.Random(1).randbytes(256*192*3))
    ex=Image.Exif()
    ex[271]='PRIVATE-camera'
    ex[34853]={1:'N',2:(1.,2.,3.)}
    icc=ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    for ext in ['jpg','webp','png']:
        f=d/('test.'+ext)
        im.save(f,exif=ex,icc_profile=icc,xmp=b'<x:xmpmeta>PRIVATE</x:xmpmeta>')
        if ext=='jpg':
            value=b'\x1c\x02\x78\x00\x07PRIVATE'
            app=b'Photoshop 3.0\0' + b'8BIM\x04\x04\0\0'+len(value).to_bytes(4,'big')+value
            data=f.read_bytes()
            f.write_bytes(data[:2]+b'\xff\xed'+(len(app)+2).to_bytes(2,'big')+app+data[2:])
            assert 0x404 in Image.open(f).info['photoshop']
    sys.exit()
for path in sorted(d.glob('*-*')):
    op,name=path.name.split('-',1)
    src=name.removesuffix('true').removesuffix('false')
    before=Image.open((d if src.startswith('test') else Path('qa/fixtures'))/src) if not src.endswith('heic') else None
    out=Image.open(path)
    out.load()
    if op=='removeExifPhoto':
        assert not out.getexif() and not out.info.get('xmp') and not out.info.get('photoshop') and b'PRIVATE' not in path.read_bytes()
        if src.startswith('test'):
            assert before.getexif().get_ifd(34853)
            assert out.info.get('icc_profile')==(before.info['icc_profile'] if name.endswith('true') else None)
        diff=ImageChops.difference(ImageOps.exif_transpose(before).convert('RGBA'),out.convert('RGBA'))
        assert max(ImageStat.Stat(diff).mean)<5
    if op=='convertPhoto':
        white=Image.new('RGB',before.size,'white')
        white.paste(before,mask=before.getchannel('A'))
        assert max(ImageStat.Stat(ImageChops.difference(white,out)).mean)<7
    if op=='compress':assert before.size==out.size
    print(path.name,out.size,out.mode)

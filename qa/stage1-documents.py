"""After d4-engine and D5_VISUAL_SAMPLE=qa-results/stage1-sign.pdf node qa/d5-engine.mjs."""
import json
from pathlib import Path
import fitz

root=Path('qa-results/d4-engine')
outputs=json.loads((root/'results.json').read_text())['outputs']
def inspect(path,password):
    with fitz.open(path) as doc:
        if doc.needs_pass:
            assert doc.authenticate(password)
        return [(sorted(f[1:5] for f in p.get_fonts()),sorted(l.get('uri','') for l in p.get_links()),p.get_text()) for p in doc]
for item in outputs:
    assert inspect(item['source'],item['sourcePassword'])==inspect(root/item['file'],item['outputPassword']),item['file']
print(len(outputs),'outputs: page fonts, URI links and text match')
with fitz.open('qa/fixtures/d2-p1/rich.pdf') as a,fitz.open('qa-results/stage1-sign.pdf') as b:
    assert len(a)==len(b)==3
    assert [p.get_pixmap().samples!=q.get_pixmap().samples for p,q in zip(a,b)]==[False,True,False]
    assert not any(w.field_type==fitz.PDF_WIDGET_TYPE_SIGNATURE for p in b for w in p.widgets())
print('Visual mark rendered only on page 2; no digital signature field')

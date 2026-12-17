"""Run via npm run qa:release-tools -- fixtures, or serve dist-documents on port 4189."""
import fitz, tempfile, os
from pathlib import Path
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    inp=Path(tmp)/'mixed.pdf'
    out=Path(tmp)/'output.pdf'
    with fitz.open() as doc:
        for i in range(5):
            page=doc.new_page(width=400+i*100,height=600)
            page.insert_text((230,280),f"page {i+1}")
            page.insert_text((15,18),"outside")
            page.set_cropbox(fitz.Rect(10,10,page.rect.width-10,590))
            page.set_rotation((i%4)*90)
        doc.save(inp)
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME','/usr/bin/chromium'))
    p=browser.new_page(viewport={'width':320,'height':750})
    p.set_default_timeout(5000)
    q=p.locator
    p.on('pageerror',lambda e: print(e))
    for prefix in ('','en/'):
        path='/'+prefix+'documents/pdf-crop/'
        p.goto(os.getenv('D14_ORIGIN','http://127.0.0.1:4189')+path)
        assert q('link[rel=canonical]').get_attribute('href').endswith(path)
        q('[data-doc-input]').set_input_files(inp)
        p.wait_for_selector('[data-doc-run]:disabled')
        p.wait_for_selector('[data-doc-ack]:enabled')
        q('[data-doc-ack]').check()
        run=q('[data-doc-run]')
        rng=q('[data-doc-crop-range]')
        for bad in ['0','6','1,1','2-1','']:
            rng.fill(bad)
            assert run.is_disabled()
        rng.fill('1-4')
        margin=q('[data-margin]')
        for bad in ['95','-1','1.5','']:
            margin.first.fill(bad)
            assert run.is_disabled()
        for i,n in enumerate([10,20,30,5]):
            margin.nth(i).fill(str(n))
        assert q('.doc-page img').first.evaluate('e=>e.style.clipPath')=='inset(10% 20% 30% 5%)'
        assert q('.doc-page img').last.evaluate('e=>e.style.clipPath')=='none'
        assert p.evaluate('document.documentElement.scrollWidth<=320')
        p.evaluate("""()=>{document.querySelector('[data-doc-run]').click();document.querySelector('[data-doc-cancel]').click()}""")
        p.wait_for_selector('[data-doc-run]:enabled')
        assert not q('.doc-result').count()
        run.click()
        p.wait_for_selector('[data-doc-run]:enabled')
        assert q('.doc-result').count(),q('[data-doc-error]').inner_text()
        with p.expect_download() as d:
            q('.doc-result').click()
        d.value.save_as(out)
        with fitz.open(inp) as a,fitz.open(out) as b:
            assert len(a)==len(b)==5
            for i,(before,after) in enumerate(zip(a,b)):
                assert before.read_contents()==after.read_contents()
                assert before.rotation==after.rotation and before.mediabox==after.mediabox
                assert f'page {i+1}' in after.get_text()
                if i==4:
                    assert before.cropbox==after.cropbox
                else:
                    w,h=before.rect.width,before.rect.height
                    wanted=fitz.Rect(.05*w,.10*h,.80*w,.70*h)*before.derotation_matrix
                    assert after.cropbox==wanted+ (10,10,10,10),(after.cropbox,wanted)
                    assert after.get_pixmap().width==round(w*.75)
        completed=q('[data-doc-status]').inner_text()
        assert completed.startswith(('Готово ·','Done ·'))
        rng.fill('2')
        assert not q('.doc-result').count()
        assert q('[data-doc-status]').inner_text() == ''
        print(path,'canonical, 320px, input rejection, preview, cancel, download, stale result, MuPDF mixed pages, original streams, text, rotation, CropBox OK')
        q('[data-doc-clear]').click()
        q('[data-doc-input]').set_input_files('qa/fixtures/d2-p1/signed.pdf')
        p.wait_for_selector('[data-doc-error]:not(:empty)')
        print(q('[data-doc-error]').inner_text())
        assert run.is_disabled()
    browser.close()

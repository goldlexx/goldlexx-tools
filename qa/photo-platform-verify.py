"""Verify PHOTO matrix artifacts with independent Pillow and MuPDF decoders."""
import json
from pathlib import Path
import sys

import fitz
from PIL import Image

expected = {
    'compress': ('PNG', (72, 48)),
    'compress-target': ('JPEG', (960, 640)),
    'resize': ('PNG', (36, 24)),
    'convert': ('AVIF', (72, 48)),
    'crop': ('JPEG', (48, 48)),
    'rotate': ('PNG', (48, 72)),
    'adjust': ('PNG', (72, 48)),
    'watermark': ('PNG', (72, 48)),
    'remove-exif': ('JPEG', (960, 640)),
    'collage': ('JPEG', None),
    'heic-to-jpg': ('JPEG', None),
}

for manifest in sys.argv[1:]:
    records = json.loads(Path(manifest).read_text(encoding='utf-8'))
    assert records, manifest
    for row in records:
        tool = row['tool']
        path = row['artifact']
        if tool == 'photo-to-pdf':
            with fitz.open(path) as document:
                assert document.page_count == 1, row
                pixmap = document[0].get_pixmap()
                assert pixmap.width > pixmap.height > 0, row
            continue
        image_format, size = expected[tool]
        with Image.open(path) as image:
            image.load()
            assert image.format == image_format, row
            assert image.size == size if size else min(image.size) > 0, row
            if tool == 'remove-exif':
                assert len(image.getexif()) == 0, row
            if tool == 'convert':
                assert image.getchannel('A').getextrema()[0] < 255, row
    print(f'{manifest}: decoded and verified {len(records)} outputs')

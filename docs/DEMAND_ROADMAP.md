# GOLDLEXX TOOLS — demand-led roadmap (2026-12-15)

## Principles

Free, no registration, local browser processing, RU/EN, two themes, responsive, offline where practical, no mandatory external services. One monorepo; reuse existing workers, shell, upload/download components and tests. No production deployment until required CI/Fast feedback passes on the exact source SHA. No fake tools, links or claims. PHOTO and VIDEO are outside this change. MUSIC is a proposed new direction, not currently published.

## Evidence and catalog ordering

Source: OpenSEO, Google US, English, monthly search-volume estimates, 2026-12-15. Use one representative relevant query per tool, never add synonym volumes. Broad queries can include unrelated intent; numbers are not traffic forecasts. Ties use a stable explicit order. The order is identical in RU/EN and category filters. Review quarterly or when adding tools; retain all existing URLs and functionality.

- [AUDIO metrics](https://app.openseo.so/p/e68c3f3a-ba84-4b9e-a452-f74c1b4c602c/keywords)
- [DOCUMENTS metrics](https://app.openseo.so/p/53129dfc-16df-4153-a664-9b1f06d1332f/keywords)

### AUDIO: current 16 (descending demand)
| Tool | Representative query | Monthly |
|---|---|---:|
| Converter | mp3 converter | 673000 |
| Extract audio | mp4 to mp3 | 201000 |
| Recorder | voice recorder | 135000 |
| Trim | audio trimmer | 18100 |
| Ringtone | ringtone maker | 8100 |
| Split | audio splitter | 6600 |
| Reverse | reverse audio | 6600 |
| Compress | mp3 compressor | 5400 |
| Merge | audio joiner | 5400 |
| Pitch | change audio pitch | 5400 |
| Speed | music speed changer | 5400 |
| Equalizer | audio equalizer | 3600 |
| Metadata | mp3 tag editor | 2900 |
| Denoise (speech) | remove background noise from audio | 1900 |
| Volume | increase audio volume | 1300 |
| Silence | remove silence from audio | 170 |

### DOCUMENTS: current 14 (descending demand)
| Tool | Representative query | Monthly |
|---|---|---:|
| Photo to PDF | jpg to pdf | 201000 |
| Merge | merge pdf | 165000 |
| PDF to image | pdf to jpg | 165000 |
| Compress | compress pdf | 135000 |
| Split | split pdf | 33100 |
| Organize/delete pages | remove pdf pages | 18100 |
| Visual signature | sign pdf | 18100 |
| Unlock known password | unlock pdf | 14800 |
| Rotate | rotate pdf | 9900 |
| Extract text layer | pdf to text | 9900 |
| Protect | password protect pdf | 6600 |
| Number | add page numbers to pdf | 2400 |
| Watermark | pdf watermark | 1300 |
| Compress to target | compress pdf to 1mb | 390 |

### MUSIC: planned grid, descending demand
| Tool | Query | Monthly |
|---|---|---:|
| Guitar tuner | guitar tuner | 301000 |
| Virtual piano | virtual piano | 165000 |
| Guitar chord reference | chords for guitar | 135000 |
| Metronome | metronome online | 60500 |
| Ukulele tuner | ukulele tuner | 60500 |
| Piano chords | piano chords | 40500 |
| Violin tuner | violin tuner | 40500 |
| Tap BPM | tap bpm | 33100 |
| Sequencer | online sequencer | 27100 |
| Tone generator | tone generator | 22200 |
| Guitar scales | guitar scales | 22200 |
| Bass tuner | bass tuner | 18100 |
| Chord finder | chord finder | 18100 |
| Virtual drums | online drums | 12100 |
| Piano scales | piano scales | 12100 |
| Song key | song key finder | 6600 |
| Chromatic tuner | chromatic tuner | 6600 |
| Music visualizer | music visualizer | 6600 |
| BPM detector | bpm detector | 5400 |
| Chord progression generator | chord progression generator | 5400 |

Sequencer and automatic chord/key detection must pass independent scope/accuracy feasibility checks; do not ship merely to meet a target count.

## Implementation stages (in dependency order, not grid order)

- [x] S0: capture demand, inventory and existing AUDIO/DOCUMENTS ordering implementation; add order regression checks. CI acceptance is still required.
- [ ] A1: implementation submitted: six format-pair landing pages (MP4/M4A/WAV/OGG/FLAC to MP3, MP3 to WAV) in RU/EN with preselected output, distinct format guidance, crawlable links in descending demand, shared engines, canonical/hreflang/sitemap and offline resource generation. Generic converter optimized for MP3 intent. Acceptance pending CI/browser checks and source-format fixture coverage. 16 functional tools, 6 additional landing routes, 46 localized pages total.
- [ ] D1: implementation submitted: word/character counter (1000000) and line-level text comparison (40500), RU/EN private text workspace, paste/TXT input, Unicode counting, bounded comparison, SEO/offline routes and popularity ordering. Acceptance pending CI/browser checks.
- [ ] D2: TXT to PDF (8100) and Markdown to PDF (14800) implementation submitted with local preview and native print/Save as PDF (selectable text where supported, no direct byte download). Markdown intentionally supports headings, paragraphs, lists, quotations, fenced code, inline emphasis/code; raw HTML and links/images are literal text, no remote content. Browser acceptance pending. PDF crop (8100) implementation submitted: non-destructive CropBox margins, rotated-page mapping, dedicated worker, QPDF preflight and content verification. It is not redaction. Fill PDF form (1900): internal AcroForm prototype submitted; reads text, checkbox, radio and single-select dropdown fields; validates edits and reopens output to verify geometry, original content streams, field metadata and values. QPDF preflight and output checks available in prototype adapter. No public route/card. Unicode test integration submitted: use the existing PDF.js LiberationSans-Regular.ttf (1.07.4; hash pinned in approved assets, GPLv2 with font exception) and exact @pdf-lib/fontkit 1.1.1 as a development-only dependency. Tests verify Cyrillic/mixed Latin values, appearance resources, bad font rejection and unsupported glyph rejection. Browser integration and form fixture retained in history, but public route, runtime import and release notice hook withdrawn: CI found that @pdf-lib/fontkit 1.1.1 ships no full license file. See https://github.com/Hopding/pdf-lib/discussions/1791 and https://github.com/Hopding/pdf-lib/issues/1793. MIT metadata alone does not establish a complete bundled-notice inventory. Keep Fontkit development-only; never bypass the license gate. Re-evaluate the existing PDF.js annotationStorage/saveDocument path or another verified alternative. Form remains excluded from the available tool count.
- [ ] D3: OCR image to text (60500), OCR PDF (8100). Isolated browser spike submitted in `experiments/ocr/` with Tesseract.js 6.0.1, core 6.1.2, English/Russian data 1.0.0, same-origin worker/core/language assets, no IndexedDB language cache, bounded PNG and PDF rendering, sequential pages, progress and cancellation. Separate CI checks real OCR on English/Cyrillic images and scanned PDF, records timing and SHA-256 asset manifest. Chromium run 49597243976 passed exact synthetic English/Russian PNG recognition and a two-page scanned PDF, pre-cancel, pixel limit and privacy. Artifact 16906784038 reports 334 ms / 309 ms / 591 ms respectively on CI; these are small synthetic fixtures, not mobile performance promises. Pin the resolved lock and 12 candidate OCR asset hashes from that artifact; stage rejects mismatches. Prototype is not deployed; native/model/bundle notices, active cancellation, mobile memory, offline pack and public UI remain acceptance gates. Link from PHOTO rather than duplicating engine.
- [ ] D4: PDF to Word (201000), Word to PDF (90500), PDF editor (246000), EPUB to PDF (40500): separate local-only feasibility prototypes and representative quality fixtures. No release unless formatting/accuracy meets defined thresholds.
- [ ] D5: PDF to Excel (27100), HTML to PDF (22200), PDF to PowerPoint (18100), PowerPoint to PDF (18100), Excel to PDF (8100), PDF to EPUB (14800): investigate licenses, fidelity and performance before choosing implementation. Deferred if unsuitable for local browser processing.
- [ ] A2: vocal remover/instrumental separation (90500), transcription (audio transcription 40500): assess local model license, size, CPU/GPU, mobile performance and offline behavior. Prototype against licensed test media; fail gracefully when hardware is insufficient.
- [ ] M0: MUSIC foundation with shared direction routing, isolated build, RU/EN, theme, privacy, worker/audio context lifecycle, sitemap, offline and release config; no public links before readiness.
- [ ] M1: reusable pitch-detection engine with guitar/ukulele/violin/bass/chromatic presets; metronome, tap BPM, tone generator. Test permissions, stop/dispose, synthetic signal accuracy, Web Audio scheduling and mobile.
- [ ] M2: guitar/piano chord reference, guitar/piano scales, chord finder, chord progression generator; validated note/fingering data.
- [ ] M3: virtual piano, drums, visualizer, BPM detector, song key and sequencer after feasibility; keyboard/touch support and timing accuracy.
- [ ] R1: reorder grids with each approved feature; QA real output, cancel/limits, mobile/desktop RU/EN light/dark, offline/no file uploads, accessibility, SEO and licensing. Run required CI and release exact verified SHA, then production smoke.

For new tools, publish only after tests pass. Do not equate development priority (low risk/high value first) with catalog popularity order. Use actual metrics, avoid aggregate synonym counts, and keep the existing PDF unlock/visual signature limitations explicit.

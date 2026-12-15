# D3 OCR isolated experiment

Candidate: Tesseract.js 6.0.1 + core 6.1.2, separate 1.0.0 English/Russian integerized model packages. No production imports, route, deployment, or external runtime CDN. This experiment intentionally supports PNG and scanned PDF -> plain text only; JPEG/WebP, orientation and mixed layout, searchable-PDF export and full offline integration are separate acceptance tasks.

Run from repository root after npm ci:
- npm ci --prefix experiments/ocr --ignore-scripts --no-audit --no-fund
- IMAGE_TOOLS_DIRECTION=documents node scripts/stage-release-pdf-engines.mjs
- node experiments/ocr/stage.mjs
- npx playwright install chromium
- node experiments/ocr/browser-test.mjs

The dependency lock and candidate-assets.json are pinned from successful CI run 49597243976, artifact 16906784038. The stage script fails closed on a byte mismatch. These are experimental baselines, not production approvals. Review all package/transitive/native/model licenses and pin the resolved lock and reviewed asset manifest before integrating. The browser test checks genuine rendered Cyrillic/Latin PNG and two-page scanned PDF, same-origin assets, pre-cancel and oversized image rejection. Progress, active cancellation/initialization teardown, mobile memory, real scanned documents, Firefox/WebKit and offline behavior need acceptance before launch.

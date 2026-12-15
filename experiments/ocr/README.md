# D3 OCR isolated experiment

Candidate: Tesseract.js 6.0.1 + core 6.1.2, separate 1.0.0 English/Russian integerized model packages. No production imports, route, deployment, or external runtime CDN. This experiment intentionally supports PNG and scanned PDF -> plain text only; JPEG/WebP, orientation and mixed layout, searchable-PDF export and full offline integration are separate acceptance tasks.

Run from repository root after npm ci:
- npm install --prefix experiments/ocr --ignore-scripts --no-audit --no-fund --save-exact
- IMAGE_TOOLS_DIRECTION=documents node scripts/stage-release-pdf-engines.mjs
- node experiments/ocr/stage.mjs
- npx playwright install chromium
- node experiments/ocr/browser-test.mjs

The experiment's resolved dependency lock and exact asset hashes are generated as CI artifacts, not approved for production yet. Review all package/transitive/native/model licenses and pin the resolved lock and reviewed asset manifest before integrating. The browser test checks genuine rendered Cyrillic/Latin PNG and two-page scanned PDF, same-origin assets, pre-cancel and oversized image rejection. Progress, active cancellation/initialization teardown, mobile memory, real scanned documents, Firefox/WebKit and offline behavior need acceptance before launch.

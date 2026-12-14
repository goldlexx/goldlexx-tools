# AUDIO TOOLS — one-time final Codex audit

## Purpose

This is the single consolidated independent acceptance run for PR #41, after implementation is complete. Do not spend Codex runs on intermediate checks. Audit the current head of branch `audio/a25-mobile-qa-final` after verifying that it matches PR #41.

Before starting, fetch PR #41 and the branch head; verify that both point to the same commit. Record that SHA and audit exactly that snapshot. If they differ, stop and report the mismatch instead of auditing an ambiguous revision.

The task is **read-only**. Do not edit source, tests, documentation, lockfiles, build outputs or workflows. Do not commit, push, merge, close the PR, change Draft status, deploy or publish anything. Do not silently fix findings. Return evidence so the developer can fix all findings in one follow-up.

## 1. Establish the exact test environment

Record:
- audited commit SHA and PR number;
- OS, Android Emulator/device model, Android version, screen resolution and density;
- Chrome version and Yandex Browser version if installed;
- whether ADB, UI Automator, TalkBack and FFmpeg/ffprobe are available;
- whether the run is using OPFS or the in-memory fallback;
- language, theme, viewport and network state for each scenario.

If a requested environment or capability is unavailable, state **NOT TESTED** and why. Never claim a physical-device, TalkBack, Yandex Browser or memory-pressure test was run unless it actually was.

## 2. Run the existing automated checks

Use the repository's existing tests; do not create substitutes. Run the full AUDIO unit/build set:
```sh
npm ci --ignore-scripts
npm run build
node qa/audio/a1-unit.mjs
node qa/audio/a2-unit.mjs
node qa/audio/a3-unit.mjs
node qa/audio/a4-unit.mjs
node qa/audio/a5-unit.mjs
node qa/audio/a6-unit.mjs
node qa/audio/a7-unit.mjs
node qa/audio/a21-resample-unit.mjs
node qa/audio/a1-build.mjs
node qa/audio/a2-build.mjs
node qa/audio/a3-build.mjs
node qa/audio/a4-build.mjs
node qa/audio/a5-build.mjs
node qa/audio/a6-build.mjs
node qa/audio/a7-build.mjs
```

Set the AUDIO environment where required:
- `IMAGE_TOOLS_DIRECTION=audio`
- `IMAGE_TOOLS_BASE=/`
- `IMAGE_TOOLS_READY_DIRECTIONS=photo,documents,audio`
- `AUDIO_PRODUCTION=true`
- `SITE_ORIGIN=https://audio.goldlexx.ru`

Run the focused Chromium browser regressions in sequence:
```sh
node qa/audio/a1-browser.mjs
node qa/audio/a2-browser.mjs
node qa/audio/a3-browser.mjs
node qa/audio/a4-browser.mjs
node qa/audio/a5-browser.mjs
node qa/audio/a6-browser.mjs
node qa/audio/a7-browser.mjs
node qa/audio/a8-extract-browser.mjs
node qa/audio/a16-recorder-browser.mjs
node qa/audio/a17-metadata-browser.mjs
node qa/audio/a20-aac-browser.mjs
node qa/audio/a20-quality-browser.mjs
node qa/audio/a21-rates-browser.mjs
node qa/audio/a21-load-browser.mjs
```
Install FFmpeg/ffprobe before A8, A17, A20 and A21 tests. Install Playwright Chromium and its system dependencies. These scripts cover the earlier worker slices, recorder permissions and cleanup, ID3 tag preservation, AAC/M4A/M4R, MP3 bitrate/input compatibility, sample-rate resampling, OPFS cancellation and memory/load behavior.

Run the production/offline acceptance `qa/audio/a18-final-browser.mjs` with `AUDIO_BROWSER=chromium`, `firefox` and `webkit`. Run `qa/audio/a22-usability-browser.mjs` separately with the same three browser engines, installing the matching Playwright browsers first.

Do not change a test to make it pass. Capture complete failing command, exit code and relevant logs. Do not treat skipped jobs as passes.

## 3. Android mobile QA — all 16 tools

Use Chrome on Android Emulator and ADB/UI Automator. Test the actual current branch build, not a previous deployed version. For every tool:
1. Open the RU page and EN page where practical.
2. Select a valid local fixture using the native file picker.
3. Confirm selected filename and size are visible immediately; measure the interval from the picker change event to the confirmation UI. Target: **100 ms or less**.
4. Confirm probing, ready and error states are visible and not clipped or hidden behind the sticky header.
5. Start processing with the launch controls near the bottom of a short viewport.
6. Confirm the visible “Результат готов — перейти” / “Result ready — view” action remains available while the actual download control is off-screen.
7. Tap it, confirm navigation to the result, and verify the actual download control is visible and tappable. The jump action should disappear only after the download control is fully visible.
8. Download the result; verify non-zero size, correct extension and successful decoding/playback. Record output size and duration.
9. Check cancellation, invalid input and limit errors where relevant.
10. Record screenshots and relevant logcat/browser console output.

Test these tools individually:

| # | Tool | Required operation |
|---|---|---|
| 1 | Convert | WAV and at least one compressed output (MP3 or OGG Opus) |
| 2 | Compress | MP3 or OGG Opus with a selected bitrate/target size |
| 3 | Extract | Extract an audio track from a valid video fixture |
| 4 | Trim | Export a valid selected range |
| 5 | Ringtone | Export MP3 and M4R where supported |
| 6 | Split | Split into multiple parts; download each part and the ZIP |
| 7 | Silence | Remove a quiet section from a suitable fixture |
| 8 | Denoise | Process a supported 48 kHz voice fixture |
| 9 | Equalizer | Apply a non-flat EQ setting |
| 10 | Pitch | Change pitch while preserving duration |
| 11 | Reverse | Reverse a short supported fixture |
| 12 | Recorder | Record, stop, preview and download a microphone recording |
| 13 | Metadata | Read and write supported MP3 tags; verify the exported MP3 |
| 14 | Merge | Merge at least two valid audio files |
| 15 | Volume | Adjust gain or normalize peaks |
| 16 | Speed | Change speed and verify the resulting duration |

Do not mark a tool PASS merely because its page opens. The operation and downloaded output must be verified.

## 4. Recheck every finding from the 2026-12-14 mobile QA report

### P1 — exact 128 MiB WAV boundary
- Use stereo PCM16 fixtures at 88.2 kHz and 96 kHz.
- Exactly 128 MiB output must be accepted.
- One PCM frame below must be accepted.
- One PCM frame above must be rejected with a clear limit message.
- Confirm duration-to-frame conversion does not add a frame because of floating-point rounding.
- Confirm rejection leaves no temporary job file and the tool becomes usable again.

### P1 — result below the viewport
- Repeat on 360, 375 and 411 px widths and a short viewport height.
- Trigger processing with the run button at the lower edge.
- Confirm the result-ready action is visible beside the launch controls.
- Confirm it remains visible until the real download control is fully visible.
- Confirm the action scrolls to the result without the sticky header covering its heading.

### P2 — file confirmation and warnings off-screen
- Select valid files and verify filename, size and pending/ready/error status.
- Check that off-screen picker confirmation and validation warnings scroll into view.
- Confirm warning text is not clipped or covered by the sticky header.
- Test an invalid file and an invalid trim range.

### P2 — 1 MiB / 11 MiB files and fallback limits
- In standard OPFS mode, verify 1 MiB and 11 MiB valid audio inputs can be selected and probed.
- If possible, force the in-memory fallback and verify both valid 11 MiB stereo PCM16 fixtures: 96 kHz / approximately 30.04 s can be processed; 48 kHz / approximately 60.07 s is rejected by the 60 s fallback duration limit with a clear explanation. Keep the output below 16 MiB in both cases so the duration limit is the reason for the second rejection.
- Confirm the UI does not report a generic decode failure for a storage/duration limit.

### P2 — split temporary WAV cleanup
- Run split twice on the same page, download the ZIP, then repeat.
- Inspect `goldlexx-audio-temp` after each run.
- Confirm no `job-*.wav` files accumulate after small outputs are materialized or after results are cleared.
- Confirm the ZIP still contains valid playable parts after temporary OPFS files are removed.

### P2 — OPFS concurrency and cleanup
- Confirm the encoder holds the result lock while writing.
- Confirm a reader acquires the same lock before reading the OPFS snapshot.
- Confirm stale cleanup does not delete a currently written, read or previewed result.
- Confirm cancellation/error cleanup waits for active readers, then removes the job file.
- Confirm clearing a large result releases the lock and removes its file.
- Check both OPFS and fallback behavior. If cross-tab testing is possible, keep a large result open in one tab while a second tab runs stale cleanup.

### P2 — footer
- Check Russian and English footer at 360 px and 411 px.
- Confirm the support action does not shift out of alignment or overlap footer links.

## 5. Offline, localization, accessibility and privacy

- Verify all **34 RU/EN pages** open after the site has been cached and the network is disabled.
- With network disabled, process a local audio file and download a valid result.
- Confirm selected audio bytes are not sent to any remote host. Report any non-local request, including method and URL.
- Check light and dark themes, keyboard focus, touch targets, text zoom to 150%, accessible names and live announcements.
- Use TalkBack on the emulator if available; otherwise mark NOT TESTED.
- Check browser console errors, uncaught exceptions, failed worker loads, service-worker failures and unhandled promise rejections.
- Exercise cancellation, repeated file selection, changing settings after a result, page navigation and returning to the tool.

## 6. Output storage and device pressure

- Check small results (up to 16 MiB) remain usable after materialization and OPFS unlink.
- Check large results remain usable in OPFS until cleared.
- If practical, simulate low storage/quota and Android memory pressure. Verify there is a recoverable error, no stuck busy state, no crash and no silent data loss.
- Verify a failed or cancelled operation does not leave orphaned OPFS files beyond the documented stale-cleanup window.

## 7. Final report format

Return one consolidated report with:
1. **Executive verdict:** PASS / PASS WITH LIMITATIONS / FAIL.
2. Exact audited SHA and environment.
3. A 16-row tool matrix: PASS / FAIL / NOT TESTED, fixture, output format/size, decode result and evidence.
4. A finding matrix: severity, exact reproduction steps, expected vs actual, screenshot/log reference, affected browser/device, confidence.
5. Separate results for the six original findings above.
6. Automated check results with actual job/command names and statuses; skipped is not passed.
7. Tests unavailable due environment limitations.
8. A short prioritized list of only genuine remaining defects.

Do not make code changes. Do not mark the PR ready, merge it or deploy. Hand the report back to the developer, who will implement all required fixes before any release decision.

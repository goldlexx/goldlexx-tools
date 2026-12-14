# A25 — Android acceptance checklist

Use this checklist against the current A25 PR head before removing Draft status. This is a manual Android acceptance pass; the browser CI is not a substitute for it.

## Test setup

- [ ] Install/open the site build produced from the A25 branch head.
- [ ] Record device/emulator model, Android version, Chrome version, viewport size, language and theme.
- [ ] Test both Russian and English, light and dark themes.
- [ ] Run once online, then repeat the route/offline checks with the network disabled.
- [ ] Use known-good local fixtures. Do not upload audio to a remote service.

## Shared mobile behaviour

- [ ] Select a file with the picker while the page is scrolled near the bottom.
- [ ] Confirm the filename and size appear beside the picker immediately; target is within 100 ms.
- [ ] Confirm the probing, ready and error states remain visible. If the confirmation is below the viewport, the page scrolls it into view.
- [ ] Start processing while the launch controls are near the bottom of the screen.
- [ ] If the result panel is outside the viewport, confirm **“Результат готов — перейти” / “Result ready — view”** remains visible beside the launch controls.
- [ ] Tap the result action. Confirm it scrolls to the result and the result heading is not hidden under the sticky header.
- [ ] Confirm the download action is visible and tappable; download the result and verify it is non-empty and decodes/plays.
- [ ] Trigger an invalid file and an over-limit file. Confirm the explanation is visible and not clipped.
- [ ] Check that no horizontal overflow, clipped dialog, stuck “processing” state, browser error page or app crash occurs.

## 16-tool operation matrix

For every tool, select a valid local fixture, perform its normal operation, download the result where applicable, and verify that the downloaded file is non-empty and decodable.

| Tool | Operation to verify | Result check |
|---|---|---|
| Convert | Convert a valid audio file; exercise WAV and one compressed format | Correct extension, playable output, correct displayed format/size |
| Compress | Compress to MP3 or Ogg Opus | Output downloads; actual size and target-size status are truthful |
| Extract | Extract the primary audio track from a video with audio | Audio output downloads and plays |
| Trim | Export a selected section | Duration matches the selected range |
| Ringtone | Export a ringtone section as M4R or MP3 | Correct extension and playable output |
| Split | Split into multiple parts and create the ZIP | Each part and the ZIP download; ZIP opens and contains playable parts |
| Silence | Remove a long quiet section | Output plays and duration changes as expected |
| Denoise | Apply noise reduction to a supported 48 kHz voice fixture | WAV downloads and plays |
| Equalizer | Apply a non-flat EQ preset or band change | WAV downloads and plays |
| Pitch | Change pitch without changing duration | WAV downloads and plays; duration is preserved |
| Reverse | Reverse a short fixture | WAV downloads and plays |
| Record | Record a short clip | Recording downloads and plays |
| Metadata | Open and inspect metadata for a supported file; exercise the available metadata action | Displayed metadata is coherent; any exported result opens |
| Merge | Merge two short WAV files | Merged WAV downloads and plays |
| Volume | Adjust gain or normalize peaks | WAV downloads and plays; displayed peak/gain values are plausible |
| Speed | Change speed using a preset | WAV downloads and plays; duration changes as expected |

Record any tool that cannot be completed, the exact error text, and whether the problem is reproducible.

## P1 — WAV 128 MiB boundary

Use stereo PCM16 fixtures at 88.2 kHz and 96 kHz. Keep the fixture files local to the device.

- [ ] A valid WAV whose calculated output is exactly **128 MiB** is accepted.
- [ ] A fixture one PCM frame below the boundary is accepted.
- [ ] A fixture one PCM frame above the boundary is rejected with a clear limit message.
- [ ] No extra frame is added by floating-point duration rounding.
- [ ] After rejection, controls recover and no temporary OPFS job file remains.

## P2 — input sizes and fallback limits

- [ ] In standard OPFS mode, valid local WAV inputs of exactly 1 MiB and approximately 11 MiB can both be selected, probed and processed.
- [ ] If the in-memory fallback can be forced, verify an approximately 11 MiB stereo PCM16 output at 96 kHz / 30.04 seconds is accepted.
- [ ] In the same fallback mode, verify an approximately 11 MiB stereo PCM16 output at 48 kHz / 60.07 seconds is rejected specifically by the 60-second duration limit, with a clear message rather than a decode error.
- [ ] After a rejected file, select a valid file and confirm the tool recovers without reloading.

## P2 — footer

- [ ] Check the Russian and English footer at 360 px and 411 px.
- [ ] Confirm the support button stays aligned with the footer links and does not overlap or create horizontal scrolling.

## OPFS and cleanup

- [ ] A small output (up to 16 MiB) remains playable/downloadable after its temporary OPFS entry is removed.
- [ ] A larger output remains playable/downloadable while the result is open.
- [ ] Clearing the result or leaving the page releases its temporary storage.
- [ ] Split ZIP generation still succeeds after small part outputs have been materialized and cleaned up.
- [ ] If practical, keep a large result open in one tab while opening the site in a second tab; stale cleanup must not remove the active result.

## Offline and final record

- [ ] All 34 RU/EN routes open from the offline cache.
- [ ] With the network disabled, at least one conversion and one non-conversion tool still process a local file and download a valid result.
- [ ] No request containing the selected file is sent to a remote host.
- [ ] Save screenshots of picker feedback, the result action before/after tapping, and any failures.
- [ ] Record PASS/FAIL per tool, fixture name/size, result extension/size, and any Android logcat errors.

## Acceptance gate

Do not mark Android acceptance complete until all 16 tools have been exercised and the P1 boundary test passes. Then run the final Codex audit and review any findings before changing the PR from Draft.

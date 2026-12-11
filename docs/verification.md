# Verification

Last browser audit: **12 December 2026 (Asia/Jakarta)**.

## Bilingual interface and responsive layout

The running localhost app was exercised through the in-app Chromium browser, using its real UI controls.

| Coverage | Result |
| --- | --- |
| Chord Finder, Vocal Remover, Chord Identifier, Progressions, Song Library | All five visited |
| Indonesia and English, each at 320, 390, 768, and 1440 px | 40 combinations checked |
| Visible application copy, controls, page width and clipped buttons | No remaining issues found in the checked states |
| Navbar at 1121, 1130, 1200, 1440, and 1920 px, in both languages | No overlapping logo, links, selector, or menu button |
| Expanded mobile navigation | Labels visible; language selector remains accessible |
| Search with no matches and invalid file submission | Correct localized messages |
| Refresh and navigation after language selection | Language retained |
| Real vocal job with a two-second synthesized clip | Completed; all three audio players loaded with two-second duration; result/download labels verified in both languages |
| Live synthesized microphone demo | Detected C with diagrams/history; switching language did not stop detection |
| Long hardware device names at 320 px | Full selected name displayed below the compact selector in both languages |

The audit fixed untranslated Indonesian chrome and library labels, localized file selection and browser form validation, added accessible audio-player labels, corrected singular English counts, increased the language selector to a readable 16 px, and exposed full selected microphone names on narrow screens. User filenames, titles, hardware names and chord notation are deliberately preserved. Native OS/browser dialogs and audio-control chrome use the OS/browser language. The final browser console check had no errors; the temporary viewport override was reset and Indonesia restored.

## Automated verification

`npm test`: **46 tests passed**. After the final microphone-caption adjustment, all **17 affected UI/i18n tests** passed again. The suite covers:

- Real synthesized PCM: triads/sevenths, noise, tuning, inversions, rapid changes, silence, and microphone-sized windows.
- Chord transposition, capo, guitar/piano notes, and generated progression WAVs.
- Real HTTP and temporary-disk library persistence, byte ranges, failed/truncated uploads, restart reads, source matching, and migration.
- Cache reuse without repeated downloads, extraction or detection; cancellation and retry behavior.
- DOM workflows for progressions, library search/delete/undo, microphone permission/device handling, and vocal job completion.
- Language persistence, unavailable browser storage, tab synchronization, metadata/ARIA, changing status/error messages, form validation, literal user content, and preserved playback/stream/form state.

Browser audio, microphone hardware and vocal processing are stubbed in the DOM tests. Synthetic DSP tests use real audio samples with known labels. Passing these tests does not establish transcription accuracy for arbitrary songs or the musical quality of vocal separation.

The baseline analyzer in `tests/fixtures/analyzer-v1.mjs` is retained only for reproducible comparisons; the app uses the current analyzer in `public/`.

## Local-only artifacts

Recorded audio, downloaded video/audio, saved library records, model/environment files, reference-site captures, and historical sample reports remain local and are excluded from Git. The repository contains source, test fixtures, and reusable setup/verification tools.

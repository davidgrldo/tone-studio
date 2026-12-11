# Tone Studio

## Kubernetes container

The image built by `.github/workflows/container.yml` runs the Node service on
port 4173. Set `HOST=0.0.0.0` inside Kubernetes; when using an HTTPS ingress,
set `PUBLIC_ORIGIN` to its exact public origin so Host and API Origin checks
accept it. Mount persistent storage at `/app/.data` for the saved song library,
and a bounded temporary volume at `/app/.cache` for extraction jobs. The base
image includes FFmpeg through `ffmpeg-static`; optional yt-dlp and Demucs are
not included. Their endpoints report unavailable until those tools are added.

The repository has no built-in authentication. Restrict access at the ingress
before exposing upload and media-processing endpoints to the Internet.

**Listen. Learn. Play.** A local music workspace for finding chords, separating vocals, identifying live chords, building progressions, and keeping a practice library.

## Features

- **Chord Finder:** upload audio/video or provide a YouTube link; follow a paginated chord timeline, view guitar/piano diagrams, transpose chord labels, and use beginner chord shapes with capo suggestions.
- **Vocal Remover:** separate vocals and instrumental audio using Demucs on your computer; preview and download WAV stems.
- **Chord Identifier:** choose a microphone, see stabilized live chord estimates, or try the synthesized demo without a microphone.
- **Progressions:** select a key and scale, arrange diatonic chords or presets, preview playback, and save an audible progression.
- **Song Library:** search, filter, preview, export, delete, and undo deletion of saved results.
- **Indonesia / English:** switch every menu without reloading or interrupting playback, processing, or microphone capture. Labels, status messages, supported server errors, validation, and diagram descriptions follow the selected language.

## Run locally

Requirements: **Node.js 22+**. The bundled vocal-separation setup targets **Windows x64**. Internet is needed for installation, model downloads, and fetching YouTube audio.

```powershell
git clone https://github.com/davidgrldo/tone-studio.git
cd tone-studio
npm ci
npm run setup:youtube
npm run setup:vocals
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). No frontend build step is required. Stop the server with `Ctrl+C`. To use another port in PowerShell:

```powershell
$env:PORT = '4174'
npm start
```

File-based chord analysis and progression tools work without the optional YouTube and vocal-separation setup. `ffmpeg-static` is installed by npm. The YouTube setup installs yt-dlp and verifies its release checksum; `YT_DLP_PATH` can override its executable path. The vocal setup installs project-local Python, CPU PyTorch, Demucs, and its model under `.tools` and `.venv`; allow several GB of disk space.

## Saved results and audio

Completed analyses automatically save to **`.data/library`** in the project. Records contain chord metadata and audio; they remain available after clearing browser data and can be opened in another browser on the same computer through the local server.

- YouTube videos are matched by video ID. Local files are matched by SHA-256 of their contents, so renamed copies reuse the same result.
- Reopening or refreshing restores compatible results without downloading, extracting, or analyzing again.
- A new detection version updates the existing result from its saved audio. **Reanalyze this audio** explicitly forces a new analysis.
- Generated progressions are preserved independently of detection versions.
- Writes use temporary files and atomic metadata replacement. Saving errors leave the current result playable and exportable; retrying a save does not repeat detection.
- Deletion hides an item and retains its audio. Undo is available before leaving the library page.
- Older browser-only collections migrate automatically without overwriting project records or restoring deleted items.

Back up the **entire `.data/library` directory** to move or preserve your collection. Audio and metadata are excluded from Git. `.cache` contains temporary extraction and vocal jobs; it is separate from the permanent library.

## Language settings

The default language is Indonesia. The navbar selection is stored per browser/origin under `tone-studio:language`, survives refresh, and synchronizes between tabs on that origin. If browser storage is unavailable, switching still works for the current page.

Song titles, filenames, device names, and chord notation remain literal. New generated progression titles use the current language. Native browser/OS file dialogs and audio-control chrome follow browser/OS settings; unknown third-party diagnostic messages are preserved verbatim.

Translations live in `public/locales.js`, keyed by source messages. `public/i18n.js` binds those messages to existing text nodes and attributes without rebuilding interactive elements. Use `setText` / `setAttributeText` for application messages, `setUserText` for user content, and `localize` after adding HTML templates.

## Limits and privacy

- Audio/video uploads: up to **256 MB / 30 minutes**.
- YouTube: HTTPS video links, up to **30 minutes / 64 MB**, with an available M4A stream. Live streams and playlists are unsupported. Restrictions, login requirements, or network failures may prevent retrieval; browser cookies are not imported.
- Vocal separation: up to **8 minutes per job**. CPU processing can take several minutes. Results remain available for two hours or until cache cleanup; download stems for permanent retention.
- Microphone audio is neither recorded nor sent to the server. Capture starts after pressing Start and stops when the page becomes inactive. Hold a chord for 1–2 seconds; seventh chords require longer confirmation.
- Transpose changes labels and diagrams, not the recording's pitch.

Chord detection is an independent local DSP estimate, **not a verified song transcription**. Dense arrangements, vocals, percussion, inversions, or detuning may reduce accuracy. Real seventh chords are supported, but the detector does not recognize every extension or slash chord. Demucs output may retain vocal residue or alter instruments.

The browser runs chord analysis in a Web Worker. Audio extraction and vocal separation run on the local server, bound to `127.0.0.1` by default. There are no external analysis APIs, analytics, or runtime CDN dependencies.

## Verification

```powershell
npm test
node scripts/benchmark-fixtures.mjs
```

The suite covers real synthetic PCM detection, chord theory and diagrams, microphone stability, progression WAV output, project storage, migration, cache reuse, UI controls, and localization. DOM tests use stubs for browser audio, hardware permissions, and vocal jobs; they do not replace device or musical-quality testing. See [verification notes](docs/verification.md) for the browser audit and its limits.

Optional sample verification, with the server running and media you are authorized to use:

```powershell
node scripts/verify-samples.mjs '<local-audio-or-video-path>' '<youtube-video-url>'
node scripts/benchmark-chords.mjs
```

These commands write local, ignored reports/media under `research/`. The sample benchmark expects the files produced by sample verification. No recordings or downloaded reference-site sources are included in this repository.

## Project structure

```text
public/                 UI, i18n, audio player, diagrams, DSP and Worker
server.mjs              Local HTTP server and YouTube endpoint
media-service.mjs       FFmpeg conversion and Demucs jobs
library-service.mjs     Persistent project library
scripts/                Setup and verification utilities
tests/                  DSP, storage, migration, cache and DOM tests
docs/                   Verification notes
.data/                  Local library (ignored)
.cache/                 Temporary media/jobs (ignored)
research/               Local investigation and sample reports (ignored)
```

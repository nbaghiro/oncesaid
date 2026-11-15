# Architecture

Oncesaid is a voice journal for iPhone. You record an entry in one tap, the words appear as you
speak, and the entry saves itself. Ask searches what you said and plays the matching moments in
your own voice. Everything runs on the phone: there's no account, no server and no network use,
and nothing leaves the phone except a clip or an export the person chooses to send.

`.docs/plan-v1.md` holds the detailed contracts for each module and screen. This file is the map.

## What is built

v1 is complete on branch `build/v1` (November 2026): recording with live words, Days, Ask,
Moment, Share, Kept, Settings, Export everything, onboarding and the paywall, on the Squared paper
design. `pnpm check` and the 12 Maestro flows pass on the simulator, and a Release build for
devices compiles. What still needs a real iPhone is in `.docs/iphone-checklist.md`. What still
needs accounts (RevenueCat, App Store Connect, the oncesaid.app domain) is in `decisions.md`.

The backup sign-in and status screens are built on development fakes (see "Backup" below); the
backup service, encryption and sync are not. Not built, on purpose: Android, analytics and crash
reporting.

## Folder map

| Path                | What it holds                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `apps/app`          | The Expo app: Expo SDK 58, Expo Router. Routes in `app/` only pick a screen from `src/`.    |
| `apps/app/src`      | Screens, the journal layer, purchases and the paper kit, one file per concept (see below).  |
| `apps/app/modules`  | Local native modules in Swift, iOS only: `record`, `transcribe`, `embed`, `clip`.           |
| `apps/app/flows`    | Maestro flows, run in order with `pnpm --filter app flows`.                                 |
| `apps/app/fixtures` | The sample journal for development builds: `say` audio, peaks and stored transcripts.       |
| `apps/site`         | The Astro website: landing, privacy and support pages.                                      |
| `packages/core`     | Plain TypeScript with Vitest tests: words, moments, search, ranking, peaks, access, export. |
| `brand/`            | The icon and splash sources and `render.mjs`, which renders them into `apps/app/assets`.    |
| `.docs/`            | Architecture, decisions, the v1 plan, recording and storage, the iPhone checklist.          |
| `.docs/design/`     | Every screen of the app with the sample journal, for product shots: `index.html`.           |
| `.scratchpad/`      | Design explorers: `directions.html`, `names.html`, `voice-lines.html` and `sign-in.html`.   |

`.docs/design/` shows every screen and state of the app in a phone frame, from real simulator
screenshots with the development sample journal: `shots/` holds the PNG originals, `shots/web/`
840 px WebP copies, and `index.html` opens straight from the files. `make.sh` regenerates all of it
by running `flow/gallery.yaml` with Maestro on the Oncesaid simulator against Metro on 8163, then
`make-gallery.mjs`, which also lists the screens, their names and descriptions.

There's no API. The backup screens run on fakes in development builds and are absent from every
other build until a real service is set in `src/backend.ts`. Cloud backup will add `apps/api` on the same stack as LingerCam (Hono on Render,
Neon Postgres, Cloudflare R2), as described in `recording-and-storage.md`.

### `apps/app/src`

- **Journal:** `database.ts` (migrations, connection pragmas, `writeTransaction`), `journal.ts`
  (entries and kept moments, with hooks that refresh on change), `journal-files.ts` (the only
  place that builds paths), `ids.ts`, `settings.ts`, `startup.ts` (recovery and resuming ingest),
  `recorder.ts`, `ingest.ts`, `ask-index.ts`, `entry-peaks.ts`, `entry-dates.ts`.
- **Screens:** `record.tsx`, `days.tsx`, `ask.tsx` with `ask-result.tsx`, `moment.tsx`,
  `share.tsx` with `share-card.tsx`, `share-clip.ts` and `card-capture.ts`, `kept.tsx`,
  `settings.tsx`, `export.tsx` with `archive.ts`, `onboarding.tsx`, `paywall.tsx`.
- **Backup:** `backend.ts` (chooses the account and backup services, with `useSession` and
  `useBackupState`), `fake-account.ts` and `fake-backup.ts` (development builds only),
  `backup-problem.ts`, and the screens `backup.tsx` with `email-sign-in.tsx`, `backup-drawing.tsx`,
  `sign-in-buttons.tsx` and `code-squares.tsx`, `backup-status.tsx` and `backup-stored.tsx`.
  `hatch.tsx` draws a copied square and `problem-note.tsx` a problem in ink.
- **Purchases:** `purchase.ts` (the layer, picks RevenueCat when
  `EXPO_PUBLIC_REVENUECAT_IOS_KEY` is set and the stub in development builds otherwise),
  `purchase-revenuecat.ts`, `purchase-stub.ts`, `purchase-problem.ts`, `access.ts`.
- **Paper kit:** `paper.ts` (tokens, fonts, text scaling), `sheet.tsx`, `grid-lines.tsx`,
  `page-header.tsx`, `tabs.tsx`, `tab-bar.tsx`, `icons.tsx`, `icon-button.tsx`, `ink-button.tsx`,
  `pen-line.tsx` with `sample-voice.ts`, `squares.tsx`, `said-text.tsx`, `search-streak.tsx`.
- **App shell:** `root.tsx` (the stack, onboarding guard), `launch.tsx` (the launch animation),
  `player.ts` (shared playback with the current word), `legal-links.ts`, `language-name.ts`.
- **Development builds only:** `dev-tools.tsx`, `module-checks.tsx`, `record-preview.ts`,
  `sample-journal.ts`. They're reached from Settings or by `oncesaid:///dev?run=...` links, which
  the Maestro flows use.

## Native modules

Each module's TypeScript entry (`modules/<name>/<name>.ts`) is its contract.

- `record`: `AVAudioEngine` with one input tap feeding three things: 16-bit PCM segments of 30
  seconds in `.caf` (readable after a crash), the loudness peaks for the pen line (50 a second),
  and the live transcriber through `LiveAudioTap`, native to native. On stop the segments are
  encoded once into `audio.m4a` (AAC). It pauses on calls, Siri and other audio, restarts on a
  route change, recovers unfinished entries on launch, checks for 250 MB free before starting,
  and stops itself at 30 minutes.
- `transcribe`: `SpeechAnalyzer` with `SpeechTranscriber` on the device, live or from a file,
  with a start and end time for each word. It installs the locale's model when it's missing.
- `embed`: `NLContextualEmbedding`, mean-pooled into one 512-value vector per moment, for search
  by meaning.
- `clip`: a moment as a 1080 by 1920 H.264 video with caption cards and its audio, or as trimmed
  audio, at most 30 seconds.

## Data model

The SQLite database (`Documents/journal.db`, WAL, foreign keys and secure delete on) and the audio
files are the journal. Each entry has a folder, `Documents/entries/<id>/`, with `audio.m4a`,
`peaks.bin` and, while recording, `manifest.json` and `segments/`. Paths in the database are
relative to `Documents/`.

| Table            | Holds                                                                                    | Syncs later |
| ---------------- | ---------------------------------------------------------------------------------------- | ----------- |
| `entries`        | One recording: times, duration, status, locale, words as JSON with times, the transcript | Yes         |
| `kept_moments`   | A saved range of an entry by word index and time, with a copy of its text                | Yes         |
| `settings`       | Key and JSON value: onboarded, trial start, locale, the dev Plus state                   | Yes         |
| `moments`        | Overlapping passages of about 48 words, derived from an entry's words                    | No          |
| `moments_search` | FTS5 index over moments' text (porter stemming, secure delete)                           | No          |
| `embeddings`     | One Float32 vector per moment, with the model that made it                               | No          |

Ids are ULIDs. Tables that sync later carry `created_at`, `updated_at` and `deleted_at`; deleting
an entry makes it a tombstone, removes its audio and clears its words. Derived tables are rebuilt
on each device and deleted outright. An entry moves through `recording`, `transcribing`,
`indexing` and `ready` (or `failed`), and startup resumes any entry that stopped part way.

Search combines FTS5 keyword hits (60 percent of the score) with meaning hits from the in-memory
vector index (40 percent), keeps the best of overlapping moments, and plays each result from about
3 seconds before the first matched word.

## Rules

- `packages/core` imports nothing from the repo and nothing from React or Expo. ESLint enforces it.
- Apps never import each other.
- One file per concept. Tests sit beside the file they test.
- The phone's SQLite database and audio files are the journal. Nothing in the app waits on the
  network.
- Without Plus, recording and Ask open the paywall. Every existing entry stays playable,
  shareable and exportable.

## Core

`packages/core/src`, each file with a test beside it:

- `words.ts`: a spoken word with its times, finding the word at a time, joining words into text.
- `transcript.ts`: merging live final words, the live text, an entry's first line.
- `moments.ts`: overlapping passages of about 48 words that search indexes and returns.
- `query.ts`: query terms, the FTS5 query, stemming, marked words and the quote window.
- `vectors.ts`: cosine, the journal's mean, centring, and Float32 to bytes and back.
- `ranking.ts`: combining keyword and meaning hits into at most 20 results.
- `playback.ts`: where a result starts playing and the range of a shared clip.
- `peaks.ts`: decoding `peaks.bin`, the pen line's heights from the voice's envelope (see
  `.docs/voice-line-research.md`) and its SVG path.
- `year.ts`: day keys, entries per day and their shade, and the squares grid.
- `access.ts`: the 14-day trial and what the person can do.
- `archive.ts`: `journal.json` for Export everything and the audio file names.
- `limits.ts`: the 30 minute cap and the 25 minute note.
- `account.ts` and `backup.ts`: the account and backup service interfaces, and
  `service-problem.ts`, the error both reject with.
- `sign-in-code.ts`: email codes (6 digits, 10 minutes, five tries, resend after 30 seconds).
- `backup-progress.ts`: the copy order, the copied count and each day's copied square.

## Versions

iPhone only, iOS 26.0 minimum. Pinned in `pnpm-workspace.yaml` and kept in step with
`../lingercam` and `../smallwares`: Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6.0,
Node 26, pnpm 10.33.

## Ports

| Port                     | Use                                                     |
| ------------------------ | ------------------------------------------------------- |
| 8160                     | Website (Astro)                                         |
| 8163                     | Metro                                                   |
| 8161, 8162, 8164 to 8169 | Reserved: API, Postgres and storage when backup arrives |

The simulator is "Oncesaid iPhone 17 Pro" (iPhone 17 Pro, iOS 26.5).

## Brand

- **Name:** Oncesaid. Store title "Oncesaid: Voice Journal". Bundle id and package `app.oncesaid`.
  Published by GalleoApp, Inc.
- **Design:** Squared paper. A warm sheet `#fbfaf6` with a 20 pt grid `#dbe3ea`, ink `#23262d`,
  soft `#5d6370`, faint `#9aa1ad`, and one red `#c43d22` with its wash `#fbe3dc`. The red is
  only ever the voice: the pen line, the record dot, a matched phrase.
- **Type:** Kalam for what you said, Schibsted Grotesk for labels and times, both under the OFL
  and embedded by the `expo-font` plugin from `apps/app/assets/fonts/`. Use them through `FONT`
  in `apps/app/src/paper.ts` (PostScript names).
- **Shape:** hard ink outlines, 14 pt corners, round ink buttons, a solid offset shadow on the
  share card. No blur and no gradients.
- **Motion:** the pen line draws as you speak; a search runs as a red streak along a grid line.
- **Icon and launch:** the logo is the year in squares. `brand/render.mjs` writes the SVGs in
  `brand/` and renders the light, dark and tinted iOS icons, the Android adaptive layers and the
  splash mark into `apps/app/assets/`, which `app.config.ts` points at. The native splash shows
  the nine squares empty on paper; `src/launch.tsx` draws the same outlines on top, fills the
  recorded days and then today in red, and fades once the journal is open (about 0.9 seconds,
  a plain fade with Reduce Motion on). Its geometry must match `render.mjs`. The app is light
  only, so the splash has no dark version.
- Tokens live in `apps/app/src/paper.ts` and the site's `layout.astro`.

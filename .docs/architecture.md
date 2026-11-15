# Architecture

Oncesaid is a voice journal for iPhone. You record an entry in one tap, the words appear as you
speak, and the entry saves itself. Ask searches what you said and plays the matching moments in
your own voice. Everything runs on the phone with no account and no connection. The one optional
service is an end-to-end encrypted backup, which needs an account; without it nothing leaves the
phone except a clip or an export the person chooses to send.

`.docs/plan-v1.md` holds the detailed contracts for each module and screen. This file is the map.

## What is built

v1 is complete on branch `build/v1` (November 2026): recording with live words, Days, Ask,
Moment, Share, Kept, Settings, Export everything, onboarding and the paywall, on the Squared paper
design. `pnpm check` and the 12 Maestro flows pass on the simulator, and a Release build for
devices compiles. What still needs a real iPhone is in `.docs/iphone-checklist.md`. What still
needs accounts (RevenueCat, App Store Connect, the oncesaid.app domain) is in `decisions.md`.

The encrypted backup is built end to end against a local API (`apps/api`): email code sign-in,
the journal key in the Keychain, entries sealed on the phone and copied from an outbox, the
recovery sheet, and restore onto a new phone. It isn't deployed yet. Not built, on purpose:
Android, analytics and crash reporting.

## Folder map

| Path               | What it holds                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `apps/app`         | The Expo app: Expo SDK 58, Expo Router. Routes in `app/` only pick a screen from `src/`.    |
| `apps/app/src`     | Screens, the journal layer, purchases and the paper kit, one file per concept (see below).  |
| `apps/app/modules` | Local native modules in Swift, iOS only: `record`, `transcribe`, `embed`, `clip`.           |
| `apps/app/flows`   | Maestro flows, run in order with `pnpm --filter app flows`.                                 |
| `apps/api`         | The account and backup API: Hono, Drizzle and Postgres, S3-compatible storage. See below.   |
| `apps/api/seed`    | The test account's journal: `say` audio, peaks and transcripts, sealed by `src/seed.ts`.    |
| `apps/site`        | The Astro website: landing, get, support, privacy, terms. See `website.md`.                 |
| `packages/core`    | Plain TypeScript with Vitest tests: words, moments, search, ranking, peaks, access, export. |
| `brand/`           | The icon and splash sources and `render.mjs`, which renders them into `apps/app/assets`.    |
| `.docs/`           | Architecture, decisions, the v1 plan, storage, deployment, checklists, test accounts, site. |
| `.docs/design/`    | Every screen of the app with the test account's journal, for product shots: `index.html`.   |
| `.scratchpad/`     | Design explorers: `directions.html`, `names.html`, `voice-lines.html` and `sign-in.html`.   |

`.docs/design/` shows every screen and state of the app in a phone frame, from real simulator
screenshots, with the journal restored from the seeded test account: `shots/` holds the PNG originals, `shots/web/`
840 px WebP copies, and `index.html` opens straight from the files. `make.sh` regenerates all of it
by running `flow/gallery.yaml` with Maestro on the Oncesaid simulator against Metro on 8163 and
the API on 8162, then `make-gallery.mjs`, which also lists the screens, their names and
descriptions.

### `apps/api`

The backup's server, on LingerCam's stack and in its shape: Hono on Node (run as TypeScript
directly), Drizzle with SQL migrations in `drizzle/`, postgres.js, zod, the AWS S3 client for R2,
nodemailer, and Vitest integration tests against the docker compose services. Errors are
`{ code, message }` JSON. It's planned for Render with Neon Postgres and Cloudflare R2, like
LingerCam, and isn't deployed yet.

- `server.ts` (the app, `/health` and `/health/deep` for the database and storage, error JSON; migrates on start), `http.ts` (errors, logging,
  limits, production settings, `REVIEW_ACCOUNTS`), `db.ts` (schema), `storage.ts` (keys and
  signed URLs), `mail.ts` (SMTP, or the API's log when `SMTP_URL` is empty outside production).
- `accounts.ts`: email codes (6 digits, 10 minutes, five tries, a new one after 30 seconds),
  sessions (a bearer token stored hashed, 180 days from last use), sign-out and deleting the
  account with all its files.
- `backup.ts`: the wrapped journal key, the list of entries with versions and sizes, signed PUT
  URLs that fix each file's length, confirming an upload, deletes that leave a marker, and signed
  downloads. The server never sees a key or a plain byte of the journal.
- `waitlist.ts`: `POST /v1/waitlist` for the site's `/get/` page, with CORS for oncesaid.app and
  www (`CORS_ORIGINS`), stored once per address in the `waitlist` table.
- `seed.ts`: the test accounts in `.docs/test-accounts.md`. Only `pnpm api` runs it; production
  never does.

`pnpm api` starts Postgres and RustFS (S3-compatible storage standing in for R2) with docker
compose, seeds, and runs the API with reload. Settings are in `apps/api/.env` (copy
`.env.example`). The app finds the API through `EXPO_PUBLIC_API_URL` in `apps/app/.env`; without
it, the app offers no backup at all. `pnpm check` runs the API's tests, so the compose services
must be up.

### `apps/app/src`

- **Journal:** `database.ts` (migrations, connection pragmas, `writeTransaction`), `journal.ts`
  (entries and kept moments, with hooks that refresh on change), `journal-files.ts` (the only
  place that builds paths), `ids.ts`, `settings.ts`, `startup.ts` (recovery and resuming ingest),
  `recorder.ts`, `ingest.ts`, `ask-index.ts`, `entry-peaks.ts`, `entry-dates.ts`.
- **Screens:** `record.tsx`, `days.tsx`, `ask.tsx` with `ask-result.tsx`, `moment.tsx`,
  `share.tsx` with `share-card.tsx`, `share-clip.ts` and `card-capture.ts`, `kept.tsx`,
  `settings.tsx`, `export.tsx` with `archive.ts`, `onboarding.tsx`, `paywall.tsx`.
- **Backup:** `backend.ts` (the account and backup services when `EXPO_PUBLIC_API_URL` is set,
  with `useSession` and `useBackupState`), `api-client.ts` (requests and signed URL transfers,
  every failure a `ServiceProblem`), `account-service.ts`, `journal-key.ts` (the key and session
  in the Keychain), `backup-service.ts` (open, unlock, restore and copy), `backup-outbox.ts`,
  `backup-entry.ts` (an entry to its record and back), `backup-problem.ts`, and the screens
  `backup.tsx` with `email-sign-in.tsx`, `backup-drawing.tsx`, `sign-in-buttons.tsx` and
  `code-squares.tsx`, `backup-recovery.tsx`, `backup-restore.tsx`, `backup-status.tsx` and
  `backup-stored.tsx`. `hatch.tsx` draws a copied square and `problem-note.tsx` a problem in ink.
- **Purchases:** `purchase.ts` (the layer, picks RevenueCat when
  `EXPO_PUBLIC_REVENUECAT_IOS_KEY` is set and the stub in development builds otherwise),
  `purchase-revenuecat.ts`, `purchase-stub.ts`, `purchase-problem.ts`, `access.ts`.
- **Paper kit:** `paper.ts` (tokens, fonts, text scaling), `sheet.tsx`, `grid-lines.tsx`,
  `page-header.tsx`, `tabs.tsx`, `tab-bar.tsx`, `icons.tsx`, `icon-button.tsx`, `ink-button.tsx`,
  `pen-line.tsx` with `sample-voice.ts`, `squares.tsx`, `said-text.tsx`, `search-streak.tsx`.
- **App shell:** `root.tsx` (the stack, onboarding guard), `launch.tsx` (the launch animation),
  `player.ts` (shared playback with the current word), `legal-links.ts`, `language-name.ts`.
- **Development builds only:** `dev-tools.tsx`, `module-checks.tsx`, `record-preview.ts`. They're
  reached from Settings or by `oncesaid:///dev?run=...` links, which the Maestro flows use. None
  of them makes journal data: the flows get their journal by restoring a test account's backup.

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
| `settings`       | Key and JSON value: onboarded, trial start, locale, backup account, the dev Plus state   | No          |
| `moments`        | Overlapping passages of about 48 words, derived from an entry's words                    | No          |
| `moments_search` | FTS5 index over moments' text (porter stemming, secure delete)                           | No          |
| `embeddings`     | One Float32 vector per moment, with the model that made it                               | No          |
| `backup_outbox`  | Entries waiting to be copied, filled by triggers on `entries` and `kept_moments`         | No          |
| `backup_copies`  | Each copied entry's record fingerprint and version                                       | No          |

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
- `backup-api.ts`: the API's bodies and replies, shared by the app and the API, and what an
  error reply means.
- `sealed.ts`: the journal key and XChaCha20-Poly1305 sealing from `@noble/ciphers`.
- `recovery-code.ts`: the recovery sheet's code and wrapping the key with it (HKDF-SHA256).
- `backup-record.ts`: an entry's record, its bytes and its fingerprint. `base64.ts` for bytes
  in JSON.
- `sign-in-code.ts`: email codes (6 digits, 10 minutes, five tries, resend after 30 seconds).
- `backup-progress.ts`: the copy order, the copied count, each day's copied square, the
  restore's squares and an entry's time from its ULID.

## Versions

iPhone only, iOS 26.0 minimum. Pinned in `pnpm-workspace.yaml` and kept in step with
`../lingercam` and `../smallwares`: Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6.0,
Node 26, pnpm 10.33.

## Ports

| Port         | Use                                                                             |
| ------------ | ------------------------------------------------------------------------------- |
| 8160         | Website (Astro)                                                                 |
| 8161         | Website preview                                                                 |
| 8162         | API (`pnpm api`)                                                                |
| 8163         | Metro                                                                           |
| 8164         | Postgres (docker compose), databases `oncesaid` and `oncesaid_test`             |
| 8165         | Object storage, RustFS (docker compose), buckets `oncesaid` and `oncesaid-test` |
| 8166         | Marketing page server                                                           |
| 8167 to 8169 | Free                                                                            |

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
- Tokens live in `apps/app/src/paper.ts` and the site's `src/site.css`.

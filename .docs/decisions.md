# Decisions

## 2026-11-13: design direction

Squared paper, as drawn in `.scratchpad/directions.html` (direction A), is the design. A warm
off-white sheet with a 20 px grid (#fbfaf6 on #dbe3ea), one ink (#23262d) and one red (#c43d22)
for the voice, Kalam for what you said and Schibsted Grotesk for labels. The voice is drawn as a
pen line, the year fills in as squares, and a search runs as a red streak along the grid.
Margin and Late room are set aside.

Product shape: recording opens in one tap, Ask returns moments in your own voice rather than a
written answer, playback starts at the words that matched, and one moment can be sent as a short
captioned clip.

## 2026-11-13: naming shortlist

About 90 names were checked against .com and .app (RDAP), the US App Store and a web search.
The shortlist is in `.scratchpad/names.html`: Inkhum (recommended; .com and .app both free),
Penhum, Humline, Saidline, Inksay and Humday. A trademark search in classes 9 and 42 and a
Google Play check are still to do. HUM is a live US mark, which matters most for the Hum- names.

## 2026-11-13: names, round two, and repo layout

Naib set the -hum names aside. The second shortlist in `.scratchpad/names.html` is Earlier
(recommended, with getearlier.app), Oncesaid, Saidline, Saidwell and Somewhen.

The app gets its own repo in LingerCam's layout: `apps/app` (Expo SDK 58, Expo Router, with local
modules `transcribe` and `embed`), `apps/site` (Astro: landing, privacy, support), `packages/core`
(pure TypeScript for moments, timings, ranking and clips, tested without a phone), `brand/`,
`.docs/` and `.scratchpad/`. No API until backup or sync needs one. The folder is renamed once the
name is chosen.

## 2026-11-13: the name is Oncesaid

Store title "Oncesaid: Voice Journal". oncesaid.app and oncesaidapp.com were both unregistered on
13 November 2026 and no App Store app starts with the name. The folder moved from
`voicejournal-tmp` to `oncesaid`. Still to do: register the domains, and a trademark search in
classes 9 and 42 (US, Canada, EU).

## 2026-11-13: repo set up

The repo has LingerCam's tooling (pnpm workspace, Expo SDK 58, prettier, eslint, a pre-commit hook
running `pnpm check`), a minimal app that opens on a placeholder Record screen, a one-page site,
and `packages/core` with tested word timing, moment and playback logic. Ports 8160 to 8169 are
Oncesaid's. Unlike LingerCam, `.scratchpad/` is committed, since the design explorers are the
design's source for now.

## 2026-11-13: v1 scope and build plan

Naib set the first release: iPhone only with iOS 26.0 as the minimum, local only with no account
or server, transcription by Apple's SpeechAnalyzer and SpeechTranscriber (no Whisper), entries
capped at 30 minutes with a note at 25, and a 14-day free trial followed by Oncesaid Plus through
RevenueCat (placeholder prices $4.99 a month and $39.99 a year). Without Plus, recording and Ask
are locked, and every existing entry stays playable, shareable and exportable. No analytics or
crash reporting. Cloud backup is a later piece of work, but ids, `updated_at` and `deleted_at`
are in place for it.

Choices made while writing `.docs/plan-v1.md`: search by meaning uses `NLContextualEmbedding`
mean-pooled and centred on the journal's mean, over `NLEmbedding.sentenceEmbedding`, after a small
comparison on macOS where both were weak and the contextual model ranked topical queries better.
Keyword search (SQLite FTS5) carries most of the ranking weight. The trial is the app's own,
counted from the end of onboarding. Export streams a zip with `fflate` so memory stays flat.
Words are stored as JSON on each entry, and segments are tracked in a manifest in the entry's
folder rather than in SQLite, because native code writes them without JavaScript running.

## 2026-11-14: fixes from the first review

- Recording segments are 16-bit PCM in `.caf` instead of AAC `.m4a`, because an open `.m4a` can't
  be read after a kill and lost up to 30 seconds (all of a short entry). Segments are encoded once
  to AAC when the entry is joined. The free-space check at the start is now 250 MB.
- The purchase stub runs only in development builds. Any other build without
  `EXPO_PUBLIC_REVENUECAT_IOS_KEY` offers nothing to buy, and `app.config.ts` refuses a preview or
  production build without the key, so Plus can't be granted outside the App Store.
- The App Store privacy label is Purchase History and User ID (RevenueCat), not "Data Not
  Collected". Privacy copy says recordings are never sent to a server and names the iPhone's own
  iCloud Backup.
- The privacy policy and support pages are in `apps/site`. **Before submission:** register
  oncesaid.app, set up support@oncesaid.app, deploy the site and put the privacy URL in App Store
  Connect. Until then the in-app Privacy Policy link doesn't resolve.

## 2026-11-14: fixes from the second review

- A file transcription that fails for a reason that can pass (the analyzer cut off in the
  background, no space, the speech model not downloaded yet) leaves the entry in `transcribing`,
  and the next launch tries again. Only an unsupported language, no on-device speech, or a missing
  or unreadable audio file ends it without words.
- The app's privacy manifest is set in `app.config.ts`: the disk space check (E174.1) alongside
  the existing reasons, and RevenueCat's Purchase History and User ID, not linked and not used for
  tracking.
- The journal database runs with `secure_delete` on, the search index uses FTS5 secure delete,
  and a delete is followed by a WAL checkpoint, so a deleted entry's words don't stay in the file.
- The shared player keeps the audio session active, so pausing it can't stop a recording that
  starts right after, and the recorder pauses itself if no audio arrives for 1.5 seconds.

## 2026-11-14: v1 is built

The first release is complete on `build/v1`, not merged into `main`: recording with live words,
Days, Ask, Moment, Share, Kept, Settings, Export everything, onboarding and the paywall, on the
Squared paper design, with the four native modules (`record`, `transcribe`, `embed`, `clip`).
`pnpm check` and the 11 Maestro flows pass on the simulator, and a Release build for devices
compiles without signing. Two review rounds fixed 51 confirmed findings.

Decisions builders made along the way, beyond those in the entries above:

- Recording uses one `AVAudioEngine` tap for the audio file, the pen line's peaks and the live
  transcriber, so audio never crosses into JavaScript. Interruptions pause the entry and never
  resume on their own: Record offers Continue or Finish. iOS doesn't name Siri, so Siri reads as
  another app needing the microphone.
- Segments are joined by decoding and encoding once, since a passthrough join left encoder
  priming that made file transcription drift over a long entry.
- Search is keyword first (0.6 of the score, FTS5 with porter stemming) with meaning second (0.4,
  `NLContextualEmbedding` centred on the journal's mean). Results play from about 3 seconds before
  the first matched word, and a quote cut inside a sentence ends with an ellipsis.
- The purchase stub exists only in development builds, with dev tools to set trial, Plus and
  expired. Restore and purchase errors are reworded into plain sentences with a next step.
- Transactions run on their own connection with foreign keys and a busy timeout, because Expo's
  exclusive transaction opened one with foreign keys off.
- Text scaling is capped where a larger size would push the record button, tab labels or the Ask
  box off screen. The share card doesn't scale.

Still open: the checks in `.docs/iphone-checklist.md` on a real iPhone; a RevenueCat project, App
Store Connect products and real prices (the $4.99 and $39.99 prices are placeholders); registering
oncesaid.app and oncesaidapp.com, setting up support@oncesaid.app and deploying the site so the
Privacy Policy link resolves; the trademark search in classes 9 and 42; store screenshots; and a
paid Apple developer team for TestFlight.

## 2026-11-14: the pen line follows the voice

Every pen line looked like an even zigzag because of how it was drawn, not because of the sample
data. The recorder's peaks are on a dB scale from -50 dBFS, where speech fills the top of the
range, and the line averaged those values over a fixed 56 to 60 points, so pauses were averaged
away and every turn was about the same height. Research and the options compared are in
`.docs/voice-line-research.md` and `.scratchpad/voice-lines.html`.

- The pen line stays one ink stroke, now with a turn every 2.5 points worked out from its width.
  Each turn is the average loudness of its stretch in linear amplitude, so syllables dip and
  words form clusters. A gate just above the room's own floor draws pauses as a straight line,
  and the scale is 1.8 times the average voiced stretch, as Telegram does, so one loud word can't
  flatten an entry. Mirrored bars and a filled envelope were considered: bars would give Oncesaid
  the face of every other voice app, and the envelope is a blob at 14 points.
- The recorder and `peaks.bin` don't change. The byte scale converts back to amplitude exactly,
  so existing entries draw the new way without migrating.
- The sample journal's peaks were already real `say` speech and are kept. The onboarding sample
  and the Record preview used seeded random values; they now use real `say` speech stored in
  `apps/app/src/sample-voice.ts`.
- The thresholds were tuned on synthetic speech with simulated room noise. Checking them on
  iPhone recordings in a few rooms is on the iPhone checklist.
- The App Store and marketing screenshots show the old line and need capturing again.

## 2026-11-14: the squares show how much was recorded

The squares on Days said only whether a day had an entry. They now say how many, the way a GitHub
contribution graph does, so a busy week reads differently from a quiet one.

- An empty day keeps its ink outline. One entry is a light wash of the ink, then two, three, and
  four or more step up to full ink. It's the one ink at four strengths, so no new colour comes in,
  and today stays red.
- Counting is by the phone's local day, in `packages/core` (`countByDay`, `dayLevel`), with tests
  for each level and for entries either side of midnight.
- The year view has a small "Fewer ... More" key under it. The ten-week view leaves it out to stay
  quiet; tapping the squares opens the year with the key.
- The development sample journal now covers January to yesterday, 136 entries with some days of
  two to four, so the squares and the store screenshots show every shade. Its audio is about 6 MB,
  in development builds only.

## 2026-11-14: the app icon and the launch are the year in squares

The app's placeholder icon, a red pen line on squared paper, is replaced by the chosen logo, and
the launch now shows the logo filling in.

- The icon is the logo page's rendering of direction 3: the mark at 0.78 of a 1024 tile, 3.5 unit
  strokes and corners on a 100 unit square, on a plain paper ground without the grid. iOS gets
  three variants: light (ink and red on paper), dark (paper squares and red today on ink) and
  tinted (white squares on black, which iOS turns into one tone, so today isn't picked out).
  Android gets an adaptive icon on paper with a monochrome layer, ready for when the app ships
  there. All of them come from `brand/render.mjs`. They're plain PNGs rather than an Icon
  Composer file, so iOS 26 adds its own glass edge to them.
- The native splash shows the nine squares empty on paper. `src/launch.tsx` draws the same
  outlines on top, fills the recorded days in reading order, fills today red, then shrinks the
  mark slightly and fades it and the sheet once the journal is open. The fill takes about 0.6
  seconds and the fade 0.28, and the app renders underneath while it runs, so it only adds time
  when the journal opens faster than the fill. The fade also waits 0.4 seconds after the journal
  opens, because the onboarding guard brings in the first screen with a push that would otherwise
  show through. With Reduce Motion on, the mark appears filled and the sheet only fades.
- There's no dark splash. The app is light only (`userInterfaceStyle: "light"`), so iOS shows the
  light launch screen in dark mode too, and a dark splash would flash into a paper app.

## 2026-11-14: the site

oncesaid.app is the Cards design (`balanced-c.html` in the marketing explorer) with the Notes
background only, built in `apps/site` as a static Astro site with self-hosted fonts and no
framework. It has the landing page, support, privacy, terms, a 404 and `/get/`, and the details
are in `website.md`.

The site presents Oncesaid for both iPhone and Android: every download link is an App Store badge
beside a Google Play badge, and the copy and legal pages cover both stores, with RevenueCat for
both. The screenshots stay iPhone.

Every store badge links to its listing once `PUBLIC_APP_STORE_URL` or `PUBLIC_PLAY_STORE_URL` is
set, and to our own `/get/` page until then. `/get/` is a waitlist for whichever store isn't live
yet, posting to an endpoint outside this repo (`PUBLIC_WAITLIST_URL`), and it sends a phone to its
own store once that listing exists. That endpoint is the one thing needed before deploying.

Facts in the legal pages to confirm: the company's address (the pages say Delaware corporation
based in Vancouver, British Columbia, with no street address, while LingerCam's pages give a
Severn, Ontario address), British Columbia as the governing law (LingerCam's choice is still
open), the prices ($4.99 and $39.99 are the placeholder prices), retention for support emails (12
months) and waitlist addresses, the 30-day reply to privacy requests, what RevenueCat receives on
Android, and Android's backup and model downloads, since the Android app isn't built yet. The
app's Terms of Use link still opens Apple's standard licence; it can point to
oncesaid.app/terms/, which includes Apple's required terms.

## 2026-11-14: the home page is the Fan design

The site's home page is now the Fan design (`clean-a.html` in the marketing explorer) with more
words: the five phones in an arc under the headline, then a phone beside each feature, then
privacy, pricing, questions and the close. It replaces the Cards design. The Notes background art
stays, with a few more notes in the margins.

## 2026-11-15: backup sign-in follows Sealed squares

The screens for turning on the encrypted backup are built from direction C, "Sealed squares", in
`.scratchpad/sign-in.html`. A hatched square means a day's entries were encrypted on the phone and
copied, and the same squares people read on Days show it. There's still no account service, so
the screens run on fakes in development builds and don't appear in any other build.

- **The way in** is a line under the year view on Days ("These 136 entries are only on this
  phone." with "Back them up"), and a Backup row at the top of Settings, taken from direction A,
  because the year view is easy to miss.
- **The sign-in page** draws an entry with its red pen line becoming a hatched square and then a
  stored copy, says what we keep, links to "What's stored and what isn't" (direction D's list on
  its own page), and offers Apple, Google and email. Apple's button comes first and is black.
- **The email code** is LingerCam's: 6 digits, good for 10 minutes and five tries, a new code
  after 30 seconds, with its error sentences. The six digits sit in 40 point squares on the grid.
  The rules are in `packages/core/src/sign-in-code.ts`.
- **Problems are in ink,** never red: a small ink square with "!", what happened and what to do.
  Without a connection the drawing fades, the copies turn to dashed outlines, and the page says
  the journal is unchanged and still on this phone.
- **Backup is on** is also the backup's status page. The year fills with hatching as each day's
  entries are copied, oldest first, with the count, the key note and Save recovery sheet. A day
  is hatched once every entry recorded that day is copied (`backup-progress.ts`). Turn off backup
  stops copying and signs out on this phone.
- **Services:** `AccountService` and `BackupService` are interfaces in `packages/core`, with
  `ServiceProblem` codes that the screens turn into words. `src/backend.ts` chooses them in one
  place, as Readaloud does. Development builds get `fake-account.ts` (every code is 000000, Apple
  and Google sign in as a made-up address) and `fake-backup.ts`, which marks the sample journal's
  entries copied one at a time without encrypting or sending anything. Any other build has no
  backend: the backup routes are guarded off and Days and Settings don't mention backup, so a
  release build never suggests a server exists.
- **Apple and Google are drawn, not wired.** `expo-apple-authentication` needs the Sign in with
  Apple capability on a paid developer team, and Google sign-in needs iOS and web client ids;
  neither exists yet, and a token is only useful once a server verifies it. The buttons use the
  fake in development.

Still to do for the real backend, beyond `apps/api` itself: the Sign in with Apple entitlement
and `expo-apple-authentication`; a Google sign-in library with its client ids and URL scheme;
token verification, email codes and sessions on the server; the journal key, the encryption
library and the outbox table that replaces the fake's copied list; the recovery sheet (its button
says it isn't built yet); restore on a new phone; deleting the account; and the privacy label
and privacy copy for backup. Settings' privacy note still says there's no account, which stays
true for release builds until then.

## 2026-11-15: real accounts and an encrypted backup, with no demo code in the app

The backup screens ran on fakes that accepted 000000, and development builds loaded a sample
journal straight onto the phone. Both are gone. The app now talks to a real API, and the sample
journal lives in a seeded test account that signs in and restores like anyone else's.

- **`apps/api`** follows LingerCam's shape: Hono, Drizzle migrations, postgres.js, signed S3 URLs,
  `{ code, message }` errors and integration tests against docker compose (Postgres on 8164,
  RustFS on 8165, the API on 8162). `pnpm api` starts all of it. It isn't deployed.
- **Test accounts are regular accounts.** LingerCam's App Review login (`REVIEW_EMAIL`,
  `REVIEW_CODE`) is generalised to `REVIEW_ACCOUNTS`, a list of `email:code` pairs that is server
  config. The seed makes `nora.kemp@example.org`, whose backup is the old sample journal sealed
  with a key wrapped by a fixed recovery code, and `theo.marsh@example.org`, with no backup.
  `.docs/test-accounts.md` has the codes. Other addresses get their code in the API's log locally.
- **Encryption** is XChaCha20-Poly1305 from `@noble/ciphers`, in `packages/core`, so the phone and
  the seed share one implementation. The journal key is in the Keychain through expo-secure-store,
  which can't sync it through iCloud Keychain; the recovery code is how a new phone gets it.
- **Each entry is two sealed files in storage**, its record and its audio, rather than records in
  Postgres as first planned. The phone's outbox is a table filled by triggers, and a record's
  fingerprint decides whether it needs sending again.
- **Restore** is the new screens after signing in to an account whose backup this phone can't
  open: the year with the backup's days hatched, the recovery code, then the days turning to ink
  as entries arrive. An empty Days offers "Restore from a backup".
- **Apple and Google** are hidden, not faked, until there's a paid team, client ids and server
  verification. The account interface lists which ways in a build offers.
- **Without `EXPO_PUBLIC_API_URL`** a build has no backend and offers no backup, as release builds
  did before.
- **Development tools** keep only what isn't about demo data: the Plus and trial states, clearing
  the journal (which now also forgets the key and signs out, so the phone is as new), embedding,
  Ask and record checks, export, and "No connection", which makes every API request fail. The
  sample journal loader, the fakes, the 000000 note and the backup-reset and backup-hold links
  are removed. The record screen's previews stay: they draw states for screenshots and hold no
  journal data.
- **Restore writes go through the ingest queue.** Two write transactions on separate connections
  could wait on each other until SQLite reported "database is locked".

Still to do before the backup ships: deploy the API (Render, Neon, R2, an SMTP provider) with
production `SESSION_SECRET` and `REVIEW_ACCOUNTS`; point a build's `EXPO_PUBLIC_API_URL` at it;
background copying and Wi-Fi only audio; Sign in with Apple and Google; the privacy label and
policy text for backup; a check of `usesNonExemptEncryption`, which is still false although the
app now encrypts with its own cipher; and timing a restore on a real iPhone.

## 2026-11-15: going live on Render's pre-launch tier

The site and the API deploy from `main`, which now holds the app, the API and the finished site
(the `site` branch merged into `build/v1`). The setup follows LingerCam's, at the smallest size:
the site as a free Render static site, the API on Render Starter in Ohio, Postgres on Neon's Free
plan in us-east-2, sealed backups on R2 and email through Resend, all on free tiers except the
API's $7 a month. `deployment.md` has the IDs, the DNS records and what's left.

- **The waitlist is in the API.** `POST /v1/waitlist` takes the address, the platform and the
  source, keeps the first sign-up for each address, limits each IP to 10 an hour, and answers
  CORS for oncesaid.app and www only. The site's `PUBLIC_WAITLIST_URL` points at it.
- **Production never runs the seed.** Its `REVIEW_ACCOUNTS` holds only the App Review login.
- **Neon's Free plan needs the database to sleep.** It allows 100 CU-hours a month, about 400
  hours at 0.25 CU, and always scales to zero after 5 minutes idle. Render's frequent `/health`
  check no longer queries Postgres; `/health/deep` checks the database and storage, and idle
  connections close after a minute.
- **One API instance,** because the rate limits are kept in memory.
- **Not done yet:** the Neon project waits on a Free organization (the only one, Galleo, is on
  Launch), and the Render services wait on Render's GitHub app getting access to the private
  repository. R2 access keys, the Resend domain and key, the review login and the DNS records are
  Naib's steps.

## 2026-11-15: a fuller home page

The home page had long sections with one phone beside a few paragraphs. Following Readaloud's site,
the four alternating sections are now a strip of eleven captioned screens from the gallery and a
row of four phones with a short note each, and the copy is shorter throughout. The strip and the
privacy section mention the optional encrypted backup, since the app has it. The privacy policy
and the support page don't cover that backup yet.

## 2026-11-15: backend plan, proposed

A proposal awaiting Naib's decision, not a decision yet. `.docs/backend-plan.md` compares
on-device, hosted and confidential transcription and designs the backend around the result.

- **Proposed:** transcription stays on the phone by default (`SpeechTranscriber` on iPhone, a
  Parakeet or Whisper model through sherpa-onnx on Android), with WhisperKit as a fallback for the
  A13 iPhones that have no Apple model. Server transcription comes last and only if wanted: opt
  in, Plus only, Groq with zero retention, audio streamed through and nothing stored.
- Everything else stays end-to-end encrypted: search, clips and moments on the phone; the server
  holds accounts, wrapped keys, sealed files, entitlements and quotas.
- Proposed changes before the first production upload: R2 keys under `records/` and `audio/`
  rather than one prefix per entry, so lifecycle rules can treat audio separately.
- Open questions for Naib are listed at the end of the plan, starting with whether server
  transcription is wanted at all.

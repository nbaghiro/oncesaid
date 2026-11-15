# Backend plan

A proposal for Oncesaid's backend: transcription, storage, sync, search, accounts, billing and
the work around them. It's a plan for Naib to decide on, written on 15 November 2026. Nothing in
it is built, and no cloud resources were created for it. Prices and terms were read from vendors'
own pages on 15 November 2026 unless a source says otherwise; they're listed at the end.

## Summary

Keep transcription on the phone. Apple's `SpeechTranscriber` already gives word timings on the
device, and published benchmarks put its English accuracy close to or better than Whisper small.
Sending audio to a server would break the promise the product is built on, that the journal is
local first and the server can't read it, and it would add a cost that grows with every minute
recorded.

The backend then stays what it is today, an end-to-end encrypted copy of the journal, and grows
around it: Sign in with Apple and Google, the journal key in iCloud Keychain, background copying,
a second device, RevenueCat entitlements checked on the server, quotas, and Android with its own
on-device transcription. A server transcription service is the last phase and optional. If it's
built, it's opt in per person, Plus only, sends audio to a provider with zero retention, stores
nothing, and is declared in the App Store label.

Infrastructure stays small: about $9 a month at 100 people with backup, about $50 at 1,000, and
about $300 at 10,000 after a year of 5 minutes a day each, before RevenueCat's share (below).

## What exists today

All of this is on `build/v1`, read from the code.

### Recording and live transcription on iPhone

- `modules/record` runs one `AVAudioEngine` input tap. It writes 30 second 16-bit PCM `.caf`
  segments that survive a kill, computes 50 loudness peaks a second for the pen line, and feeds
  the live transcriber through `LiveAudioTap`, all in native code. On stop the segments are
  encoded once into `audio.m4a` (AAC, 64 kbps, about 29 MB an hour). Entries stop at 30 minutes.
- `modules/transcribe` uses `SpeechAnalyzer` with `SpeechTranscriber`, created with
  `attributeOptions: [.audioTimeRange]`. Live, it shows volatile text and appends final results.
  `TranscriptWords.swift` turns each timed run into words, sharing a run's time between its words
  by length when a run holds more than one. Buffers are stamped with their place in the file's
  timeline, so word times line up with the audio across pauses.
- `ingest.ts` uses the live words when there are any, and otherwise transcribes the file. Errors
  that can pass (no space, the model not downloaded) leave the entry in `transcribing` for the
  next launch. An unsupported language or a phone without on-device speech ends the entry with no
  words: it stays playable, but Ask can't find it.
- The locale's model is installed through `AssetInventory`. Every entry records the model that
  made its words (`apple.speechtranscriber/en-US`), so entries can be transcribed again later.

`SpeechTranscriber.isAvailable` is false on some iPhones that run iOS 26. Developers report it on
the iPhone 11 family and the second generation SE (A13), and Apple doesn't publish a device list
(sources 1, 2). On those phones Oncesaid records but writes out no words today.

### Android

Nothing beyond configuration. `app.config.ts` has an `android` block with the
`RECORD_AUDIO` permission and the adaptive icon, and all four native modules are iOS only. The
site already offers a Google Play waitlist.

### Ask

- `packages/core/src/moments.ts` cuts each entry's words into overlapping passages of 48 words
  with a stride of 24, each with its time range.
- Keyword search is SQLite FTS5 with porter stemming over the moments' text.
- Meaning search embeds each moment with `NLContextualEmbedding`, mean pooled into one 512 value
  vector (`modules/embed`), stored as Float32 in `embeddings` with the model's name. `ask-index.ts`
  loads every vector for the current model into memory, centres them on the journal's mean, and
  scores by cosine.
- `ranking.ts` combines keyword (0.6) and meaning (0.4) hits, keeps the best of overlapping
  moments, and returns at most 20. Playback starts about 3 seconds before the first matched word.

Everything runs on the phone. Moments, the search index and embeddings are never backed up; a
restored phone rebuilds them.

### The encrypted backup

Built end to end against the local API, not deployed (`deployment.md` has where that stands).

- **Sign-in:** email codes, LingerCam's rules. Sessions are bearer tokens stored hashed, 180 days
  from last use. Apple and Google are drawn but hidden.
- **The key:** a random 256-bit journal key made on the phone, kept in the Keychain through
  `expo-secure-store` (after first unlock, not synchronizable). The recovery sheet's code wraps it
  with HKDF-SHA256 and XChaCha20-Poly1305, and the server keeps only the wrapped key and a key id.
- **What's stored in R2:** two sealed files per entry under `backups/<account>/<entry>/`: `record`
  (times, duration, locale, title, transcriber, words with times, transcript, peaks and kept
  moments, as JSON) and `audio` (the `.m4a`). Both are sealed on the phone with the entry id and
  part bound in. Uploads use signed PUT URLs that fix the length, and the API checks sizes before
  listing the entry.
- **What's stored in Postgres:** the account's email, sessions, email codes, the wrapped key, and
  one row per entry with its version, the two sizes and `deleted_at`. Plus the site's waitlist.
- **What the server can see:** how many entries there are, their sizes, when each was recorded
  (entry ids are ULIDs), when each was uploaded, and request IP addresses. It can't read words or
  audio.
- **On the phone:** triggers fill `backup_outbox`; a record's SHA-256 fingerprint decides whether
  it needs sending again; audio uploads once. Copying runs while the app is open, with a retry
  every 30 seconds. Restore lists the backup and downloads every entry it hasn't got, oldest first.
- **Not built:** copying with the app closed, Wi-Fi only audio, the key in iCloud Keychain, a
  second device kept in step, Apple and Google sign-in, any Plus check on the server, quotas.

## The question to settle

Oncesaid says two things that a server transcription service can't both keep. Everything works
on the phone with no account and no connection, and the server can't read your journal. A
transcription service has to hear the audio to write it out, so for that feature the server, or a
provider it calls, does hear it.

There are three ways to handle this, and they aren't exclusive:

1. **On the device only.** The promise stays true as written. Accuracy, languages and features
   are whatever Apple (and later Android) ship on the phone.
2. **A server or provider, for everyone.** Better accuracy in some cases, diarisation, more
   languages. The promise becomes "we transcribe your audio and keep nothing", which is a weaker
   and different claim, and the App Store label has to declare audio.
3. **On the device first, with an opt-in server path.** The default stays local. A person can
   choose to send entries for a better transcript, with the trade explained at that moment. The
   label still has to declare it, because it's a feature the app offers (below).

## Transcription options

### Compared

Prices are batch, pay as you go, per hour of audio. "Word timings" means a start and end per word
in the response. The label column is what the App Store privacy label would need if the option
were used.

| Option                                     | Word timings                                                | Languages                             | Speed                                               | Cost an hour                                      | Retention and training                                                                    | Android                                          | Offline | Label                                   |
| ------------------------------------------ | ----------------------------------------------------------- | ------------------------------------- | --------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------ | ------- | --------------------------------------- |
| Apple `SpeechTranscriber` (built)          | Yes, a time range per run of text (3)                       | Not published; about 10 at launch (4) | Live, and about 70 times real time on an M4 Mac (4) | $0                                                | On the device                                                                             | No                                               | Yes     | Nothing                                 |
| WhisperKit, Core ML                        | Yes, `wordTimestamps` (5, unconfirmed in source)            | Whisper's 99                          | Turbo model 626 MB; streaming possible (6)          | $0                                                | On the device                                                                             | Argmax's Android SDK is paid, Parakeet based (7) | Yes     | Nothing                                 |
| whisper.cpp / `whisper.rn`                 | Experimental (8)                                            | Whisper's 99                          | Core ML encoder more than 3 times CPU (8)           | $0                                                | On the device                                                                             | Yes, but slow on Android in one test (9)         | Yes     | Nothing                                 |
| Android `SpeechRecognizer` on device       | Start time only, API 34+, filled by some services (10)      | Device dependent                      | Live; "not intended for continuous recognition"     | $0                                                | On the device                                                                             | Yes                                              | Yes     | Nothing                                 |
| ML Kit GenAI Speech Recognition            | Start offset, streaming only; files throw (11)              | 15 basic, 21 advanced (11)            | Live                                                | $0                                                | On the device                                                                             | Yes, alpha; advanced on listed phones            | Yes     | Nothing                                 |
| sherpa-onnx with Parakeet TDT v3           | Token timestamps (12)                                       | 25 European (12)                      | RTF 0.09 on a Galaxy S10, one 30 s clip (9)         | $0                                                | On the device                                                                             | Yes; about 640 MB model                          | Yes     | Nothing                                 |
| Groq, Whisper large-v3 turbo               | Yes, `timestamp_granularities=word` (13)                    | Whisper's 99                          | Batch; 10 s minimum per request                     | $0.04 (13)                                        | No retention by default, logs up to 30 days; zero retention is self serve (14)            | Same API                                         | No      | Audio Data                              |
| Deepgram Nova-3                            | Yes (15)                                                    | About 67 (16)                         | Batch or streaming                                  | $0.258 mono (17)                                  | Kept to train by default; `mip_opt_out=true` per request gives zero retention (18)        | Same API                                         | No      | Audio Data                              |
| AssemblyAI Universal-2 / U-3.5 Pro         | Yes (19)                                                    | 99 / 18 (20)                          | Batch or streaming                                  | $0.15 / $0.21 (21)                                | Audio deleted 24 to 48 h, transcripts 30 days; trains unless a paid account opts out (22) | Same API                                         | No      | Audio Data                              |
| OpenAI                                     | Only `whisper-1`, which shuts down on 26 February 2027 (23) | Many                                  | Batch, 25 MB limit                                  | $0.36 (`whisper-1`) (24)                          | Not trained on by default; zero retention needs approval (25)                             | Same API                                         | No      | Audio Data                              |
| Google Chirp 3                             | Yes, with "some degradation", batch up to 20 minutes (26)   | 111, 29 GA (26)                       | Dynamic batch is delayed                            | $0.18 dynamic batch, $0.96 standard (27)          | Not logged by default (28)                                                                | Same API                                         | No      | Audio Data                              |
| AWS Transcribe                             | Yes (29)                                                    | About 110 locales (30)                | Batch or streaming                                  | $0.36 (31)                                        | May be kept to improve the service unless an organisation opt-out policy is set (32)      | Same API                                         | No      | Audio Data                              |
| Speechmatics                               | Yes (33)                                                    | 55+ (34)                              | Batch or streaming                                  | $0.45 standard (34)                               | Batch kept 7 days; training only if enabled (35)                                          | Same API                                         | No      | Audio Data                              |
| Mistral Voxtral Mini Transcribe V2         | Yes (36)                                                    | 13 (36)                               | Batch, up to 3 hours                                | $0.18 (36)                                        | Zero retention on request, reviewed (37)                                                  | Same API                                         | No      | Audio Data                              |
| Self-hosted faster-whisper (Modal, RunPod) | Yes, `word_timestamps=True` (38)                            | Whisper's 99                          | Turbo on an L4 about 31 times real time (39)        | About $0.025 warm GPU time, plus cold starts (40) | Ours: nothing kept if the worker keeps nothing                                            | Same service                                     | No      | Audio Data                              |
| Confidential: Phala or Tinfoil Whisper     | Unconfirmed                                                 | Whisper's 99                          | Batch                                               | $0.36 on Phala (41); Tinfoil unpublished          | Runs in an attested enclave; the phone can verify the build in Tinfoil's SDK (42)         | Same API                                         | No      | Audio Data, unless Apple says otherwise |

Two notes the table can't carry:

- **Accuracy figures aren't comparable across sources.** Argmax measured `SpeechTranscriber` at
  14.0 WER on an earnings-call set against 12.8 for WhisperKit small.en (4). Inscribe measured it
  at 2.12 on LibriSpeech test-clean against 3.74 for Whisper small (43). Both are English, on Macs.
  None of these was run on Oncesaid's audio: a phone held in a room, often quiet, often personal.
- **Render has no GPUs** (44), so a self-hosted worker would run on Modal or RunPod. Fly.io says
  it is scaling back its GPU plans (45).

### On the device

**`SpeechTranscriber`** is what Oncesaid ships. Its strengths are the ones the product relies on:
live text while recording, word timings, no cost, offline, and a model the system downloads and
updates outside the app's size. Its limits are real. There's no diarisation and no custom
vocabulary, fixes arrive only with iOS updates (4), the language list isn't published, an app can
hold only a few languages at once (3), and the A13 iPhones have no model at all.

**WhisperKit** is the strongest on-device alternative on iPhone: open source (MIT), 99 languages,
word timings, and now free diarisation through SpeakerKit (5). It costs a 626 MB model download
and battery, and it doesn't do live text as cheaply as `SpeechTranscriber`. It fits as a fallback
for the A13 phones and for languages Apple doesn't cover, after recording rather than live.

**Android** has no single answer. The system recogniser and ML Kit give live text but only a start
time per word, and ML Kit refuses files. For the stored words, sherpa-onnx with Parakeet TDT v3
(25 European languages) or Whisper small covers file transcription with timestamps, at a model
download of a few hundred MB. Speed on mid-range phones hasn't been measured by anyone I found
beyond one Galaxy S10 test (9).

### On a server

Every hosted option gives word timings except OpenAI's current models, and every one puts "Audio
Data" in the App Store label. What separates them for Oncesaid is retention:

- **Groq** is the cheapest by far at $0.04 an hour, and zero retention is an account setting
  anyone can turn on (14), so one forgotten request parameter can't send audio into a training
  set. The model is Whisper large-v3 turbo, which is known to invent text over long silences.
- **Deepgram** has the best documented feature set (diarisation included in batch, about 67
  languages), but its default keeps audio for training (18). Zero retention depends on sending
  `mip_opt_out=true` on every request, which is easy to test and also easy to lose in a refactor.
- **AssemblyAI** doesn't offer zero retention for pre-recorded audio (22). **OpenAI** is retiring
  the only model with word timings (23). **ElevenLabs** keeps zero retention for enterprise.
- **Self-hosting** is cheap in GPU time (about $0.025 an audio hour on a warm L4, by arithmetic
  from RunPod's benchmark) but adds cold starts, a model to run and a service to watch. It only
  pays at volumes Oncesaid doesn't have.
- **Confidential inference** (Phala, Tinfoil) is the one server option that could support a claim
  close to "nobody can hear it": the audio is decrypted only inside an attested enclave. Tinfoil
  documents how a client verifies the enclave's build (42). It's young, prices are partly
  unpublished, and Apple's label guidance doesn't mention enclaves.

Apple's Private Cloud Compute opened to small developers at WWDC 2026 (46), but it's a language
model endpoint, and nothing found shows it accepts audio.

## Recommendation

1. **On the device stays the only path that runs by default,** on every platform. On iPhone,
   `SpeechTranscriber` as today.
2. **Cover the iPhones Apple doesn't.** On an A13 iPhone, or a language Apple doesn't support,
   transcribe after recording with WhisperKit (a model downloaded on first use, with the size
   stated). The first check is whether `DictationTranscriber`, which Apple names as the fallback
   (1), gives usable time ranges on those phones; if it does, it's smaller and needs no download.
3. **Android transcribes on the device too:** live rough text from the system recogniser where it
   exists, and the stored words from a Parakeet or Whisper model through sherpa-onnx after
   recording. Choosing between them waits for measurements on two or three mid-range phones.
4. **Server transcription is optional and comes last.** Build it only if the entries people can't
   search (unsupported languages, poor words) turn out to matter. If built: opt in, Plus only,
   explained when it's turned on, Groq with zero retention as the first provider behind a
   provider interface, audio streamed through and never written, and nothing stored but a usage
   count. Deepgram with `mip_opt_out` is the fallback if Groq's words aren't good enough, and a
   confidential provider is worth revisiting if the feature is used a lot.
5. **Everything else on the server stays end-to-end encrypted.** Search, clips and moments stay on
   the phone. The server's job is accounts, keys, sealed files, entitlements and quotas.

The reasons, in order: the privacy promise is the product, and the default path keeps it without
qualification; on-device costs nothing per minute, so the backup's cost stays flat per person;
word timings, which Ask and playback need, already work on the device; and the benchmarks that
exist don't show a server model winning by enough on English to justify the change. The cost is
accepting Apple's languages and quality on iPhone, and doing real native work on Android.

## Target architecture

```
 iPhone / Android (the journal)                         Our services
 ┌──────────────────────────────────────┐
 │ record ─► segments ─► audio.m4a      │
 │    │                                 │     ┌──────────────────────────────┐
 │    └─► transcribe (on device)        │     │ api.oncesaid.app (Render)    │
 │          words + times               │     │ Hono, Node                   │
 │    ingest ─► moments ─► FTS5         │     │  auth: email, Apple, Google  │
 │           └─► embed ─► vectors       │ TLS │  backup: keys, entries,      │
 │    Ask, Moment, clip (on device)     │◄───►│          signed URLs, quotas │
 │                                      │     │  billing: RevenueCat webhook │
 │ journal key ◄─► iCloud Keychain /    │     │  transcribe (optional, last) │
 │                 Block Store          │     └──────┬─────────┬─────────┬───┘
 │ outbox ─► seal ─────────────────────────────┐     │         │         │
 └──────────────────────────────────────┘      │     ▼         ▼         ▼
                                               │  Neon       Resend    Groq (opt in,
                                               │  Postgres   (codes)   zero retention,
                                               │  accounts,            audio streamed
                                               │  entries,             through, nothing
                                               │  entitlements         stored)
                                               ▼
                                     Cloudflare R2: sealed records and audio
                                     (signed PUT and GET straight from the phone)

 RevenueCat ──webhook──► api        App Store / Play ──► RevenueCat
```

The phone talks to R2 directly through signed URLs, as now, so the API never carries journal
bytes. The one exception is the optional transcription path, where audio passes through the API
in memory on its way to the provider.

## Storage

### R2 layout

Today both parts share a prefix, `backups/<account>/<entry>/record` and `.../audio`. R2 lifecycle
rules match prefixes (47), so a rule can't treat audio differently from records in this layout.
Before the first production upload, change it to:

```
records/<account>/<entry>      sealed record, rewritten when the entry changes
audio/<account>/<entry>        sealed audio, written once
```

Nothing is deployed yet, so this costs a change to `storage.ts`'s `keys` and the seed, and no
migration.

### Lifecycle

- **Incomplete multipart uploads:** abort after 1 day (R2's default is 7).
- **Audio to Infrequent Access after 30 days,** once storage is worth it (around 1,000 people).
  It's $0.010 a GB month against $0.015, with a 30 day minimum and $0.01 a GB to read back (47).
  Audio is read only on restore, so the trade is good. Records stay Standard, since they're
  rewritten and read on every sync.
- **No expiry rule on journal data.** Deletes are explicit (below).

### Quotas

- Plus includes backup. A per-account limit stops the bucket being used as free file storage for
  sealed blobs nobody can inspect. Proposed: 50 GB, about 50 years at 5 minutes a day or 10 years
  at 25 minutes a day. Past it, uploads are refused with a clear message, and the journal on the
  phone carries on.
- Upload rate: at most 200 upload URLs an hour per account, which a restore never needs and a
  normal day never reaches.
- The total is the sum of `record_size` and `audio_size` over live rows; an index on `account_id`
  keeps it cheap. `GET /v1/backup/usage` returns it, for a line in the backup's status page.

### Orphans

A phone can ask for an upload URL and never confirm. A weekly Render cron job ($1 a month minimum)
lists each prefix, deletes objects with no live row and older than a day, and logs the count.

### When Plus ends

Proposed: the copy stays and can still be restored for 12 months, no new uploads are accepted,
and two emails go out before it's deleted. This is an open question below.

## Keys, sync and more than one device

### The key

- **iPhone:** store the journal key as a synchronizable Keychain item, so it reaches the person's
  other Apple devices through iCloud Keychain. `expo-secure-store` can't (48), so this is a small
  Swift function in a local module (one `SecItemAdd` with `kSecAttrSynchronizable` and
  `kSecAttrAccessibleAfterFirstUnlock`) rather than a new dependency. `react-native-keychain` has
  a `cloudSync` option (49) if a library is preferred. The session token stays device only.
- **Android:** Block Store, with `setShouldBackupToCloud(true)` when
  `isEndToEndEncryptionAvailable()` is true (needs a screen lock). It holds up to 16 entries of 4
  KB, more than enough for one key, but it restores only when a new phone is set up from a backup
  (50). It doesn't keep two live Android phones in step.
- **Across platforms, and whenever the above fails:** the recovery sheet, as now.

### Keeping two devices in step

- Add a change cursor: `backup_entries.seq`, set from a sequence on every insert or update.
  `GET /v1/backup?since=<seq>` returns the rows changed since then and the new cursor. A phone
  polls on launch, on return to the foreground, and every few minutes while open. Push notifications aren't needed for a journal.
- **Entries** are created on one phone and never merged, as now.
- **Titles:** the latest version wins, as now.
- **Kept moments** live inside the entry's record, so two phones keeping different moments of the
  same entry would each overwrite the other. Fix it in `backup-record.ts` by merging: the union of
  kept moments by id, with a deleted list so an unkept moment stays unkept. This is the one real
  conflict in the model.
- **Deletes win.** A tombstone is never overwritten by an older version (the API already refuses
  a stale version).
- **Restore gets the record first and the audio on demand,** so a new phone is searchable in
  minutes even with gigabytes of audio. Playback of a moment whose audio hasn't arrived fetches
  that one file.

### Copying in the background

`expo-background-task` (`BGTaskScheduler` on iOS, WorkManager on Android) copies records whenever
it's given time, and audio only on Wi-Fi unless the person allows cellular. The outbox and
fingerprints already make it safe to stop at any point.

Sealing runs in JavaScript today, and a restore of 136 short entries took about a minute and a
half on the simulator. If that's slow on a phone, seal in native code with libsodium's
XChaCha20-Poly1305, which is byte-compatible with `@noble/ciphers`.

## Search

### Stays on the device

Ask runs on the phone and should keep doing so. Any search the server could run would need
either the plain text or something derived from it:

- **Embeddings on the server** leak meaning; published research recovers text from embeddings.
- **Encrypted keyword indexes** (blind indexes of hashed words) leak which entries share words and
  how often a word occurs, and Oncesaid's server would learn search patterns over time.

Neither is worth the change to the promise. Ask needs no network, so there's nothing to gain in
speed either.

### A large journal on the phone

Assuming about 140 words a minute (an assumption, not a measurement), 5 minutes a day is about
10,600 moments a year. FTS5 handles that easily. The in-memory vector index is the part that
grows: 512 Float32 values a moment is about 22 MB a year, so five years is over 100 MB held in
memory for Ask.

- **Quantise to int8** with one scale per vector: four times smaller (about 5.5 MB a year), and
  cosine ranking barely moves on vectors centred as these are. Measure on a seeded large journal
  before choosing.
- **Or score in native code** from the SQLite blob without holding every vector in JavaScript.
  `sqlite-vec` was in the original plan and is the other option.
- **Back up embeddings, sealed, per model.** A restore of years of entries otherwise spends a
  long time embedding. A sealed `vectors` file per entry, ignored when the model name differs,
  saves that. It's a small addition to the record format.

Android's embeddings will come from a different model, so vectors are never compared across
platforms. Each device rebuilds or downloads only vectors for its own model.

## Server transcription, if built

The design that keeps the most of the promise:

- **Opt in, per person, in Settings,** with one screen that says what changes: the audio of each
  chosen entry is sent to Groq, written out and not stored by Oncesaid or Groq, and the words come
  back to the phone. Then per entry ("Write this out again") or for every new entry.
- **No queue and no stored jobs.** The phone sends `POST /v1/transcriptions` with the plain audio
  as the body. The API checks the session, Plus and the monthly allowance, streams the body to
  Groq without writing it to disk, and returns the words. A 30 minute entry is about 14 MB, under
  Groq's upload limit (13). If the phone is suspended mid-request, it simply tries again later;
  the entry's state (`transcribing` with a `server` flag) lives on the phone, as the rest of
  ingest does.
- **What the server keeps:** one usage row per request with the account, seconds, provider, model
  and time. No entry id, no words, no audio. Logs never include bodies.
- **The words** replace the entry's words only if the person accepts them (a comparison on the
  Moment screen), and the entry records the model, so this is undoable by transcribing on the
  phone again.
- **Allowance:** 20 hours a month on Plus, which covers 40 minutes a day.
- **Going direct instead:** the phone could call the provider itself with a short-lived key, so
  audio never touches Oncesaid's servers. Groq doesn't document short-lived keys; Deepgram does.
  Passing through the API keeps the provider key secret and the allowance enforceable, and Render
  counts the outbound bytes against bandwidth (about 29 MB an hour of audio).

## Clip export

Clips stay on the phone (`modules/clip`): a 1080 by 1920 H.264 video with caption cards, or
trimmed audio, at most 30 seconds, handed to the share sheet. Nothing about them needs a server.
Android needs its own writer (Media3 Transformer) when that platform is built. A hosted share link
would be a new feature that puts a plain clip on our storage, and isn't proposed.

## Accounts

- **Sign in with Apple:** `expo-apple-authentication` on a paid developer team. The phone sends the
  identity token, the authorization code and the nonce. The server checks the token's signature
  against Apple's keys, `iss`, `aud`, `exp` and the nonce, then exchanges the code (valid for 10
  minutes) for a refresh token, which it stores encrypted with a server key. Deleting the account
  revokes that token through Apple's REST API, which Apple asks apps with Sign in with Apple to
  do (51). A server-to-server notification endpoint handles Apple's consent-revoked and deleted
  events.
- **Google:** GoogleSignIn-iOS on iPhone and Credential Manager on Android (52), through one Expo
  library. The server checks the ID token with Google's client library: signature, `aud` one of
  our client ids, `iss`, `exp` (53).
- **Identities:** a new `identities` table maps (provider, subject) to an account. An account can
  have several. Accounts aren't merged by matching email, because Apple's relay addresses differ
  and an unverified match could hand one person's backup to another. Adding a second way in
  happens while signed in.
- **Email codes** stay, for people who use neither, and for App Review.
- **Sessions** stay as they are.

## Billing and Plus

- RevenueCat in the app, as built. On sign-in the app calls `Purchases.logIn(accountId)`, so the
  RevenueCat customer and the Oncesaid account share an id.
- A webhook at `POST /v1/billing/revenuecat`, checked by its authorization header, writes an
  `entitlements` row: whether Plus is active and until when. Events are stored by id so a retry
  isn't applied twice. When a row is missing or stale, the API asks RevenueCat's REST API once and
  caches the answer.
- **The server checks Plus** before issuing upload URLs and before any server transcription.
  Downloads and restore are never gated, in keeping with "every existing entry stays yours".
- RevenueCat is free under $2,500 of tracked revenue a month, then charges 1% (54). Whether
  webhooks are included below that line isn't stated outright on the pricing page.

## Observability, abuse and limits

- **Logs:** the API's JSON logs (already masked emails, no bodies) to Better Stack or Axiom on
  their free tiers (55, 56). Retention 30 days at most, stated in the privacy policy.
- **Errors:** Sentry's free Developer plan for the API only (57), with `beforeSend` removing
  headers and bodies. The app stays without crash reporting, as decided for v1, unless Naib
  changes that; it would add Crash Data to the label.
- **Uptime:** a monitor on `/health/deep` every few minutes, which wakes Neon. On Neon's Free plan
  that spends CU-hours, so it waits for Launch.
- **Rate limits** are in memory today, which is why the API runs as one instance. When a second
  instance is needed, move them to Postgres (a small table with expiring counters) rather than
  adding Key Value at $10 a month.
- **Abuse:** sign-in limits exist. Add the quotas above, a cap on accounts per IP a day, and a
  daily alert when any account's storage grows by more than a few GB.

## Deleting data

- **An entry:** the phone deletes its files in R2 on the next sync and leaves a marker, as built.
- **The account:** in the app (Apple requires it, 51). The API deletes both prefixes, the rows
  (cascades), sessions and identities; revokes the Apple token; asks RevenueCat to delete the
  customer; and deletes usage rows. Already built for email accounts except the last three.
- **What lingers:** Neon keeps history for its restore window, so a deleted row exists there
  until the window passes; logs until their retention ends; R2 deletes are immediate. The privacy
  policy should say both.
- **Lapsed Plus:** as above, after 12 months with warnings.
- **The phone's journal** is never touched by any server action. Deleting the account says so.

## Data model and API additions

### Postgres

| Change                               | Columns                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| New `identities`                     | `provider` (apple, google), `subject`, `account_id`, `email`, `apple_refresh_token` (encrypted), `created_at`; unique (provider, subject) |
| New `entitlements`                   | `account_id` (key), `plus`, `expires_at`, `product`, `store`, `updated_at`                                                                |
| New `billing_events`                 | `id` (RevenueCat event id, key), `received_at`; kept 90 days                                                                              |
| `backup_entries`                     | add `seq` (bigint from a sequence, updated on every write), index (`account_id`, `seq`)                                                   |
| `accounts`                           | add `plus_lapsed_at`, `last_seen_at` (for the lapsed-copy policy)                                                                         |
| New `transcription_usage` (if built) | `id`, `account_id`, `seconds`, `provider`, `model`, `created_at`                                                                          |
| `sessions.method`                    | already allows apple and google                                                                                                           |

### Routes

| Route                                | Does                                                                  |
| ------------------------------------ | --------------------------------------------------------------------- |
| `POST /v1/auth/apple`                | Verifies the identity token and code, signs in or creates the account |
| `POST /v1/auth/apple/events`         | Apple's server-to-server notifications                                |
| `POST /v1/auth/google`               | Verifies the ID token, signs in or creates the account                |
| `POST /v1/me/identities/:provider`   | Adds a way in to the signed-in account                                |
| `POST /v1/billing/revenuecat`        | The webhook                                                           |
| `GET /v1/backup?since=`              | Entries changed since a cursor, and the new cursor                    |
| `GET /v1/backup/usage`               | Bytes stored and the limit                                            |
| `POST /v1/transcriptions` (if built) | Audio in, words out, nothing stored                                   |
| `DELETE /v1/me`                      | Extended: Apple revoke, RevenueCat delete, usage rows                 |

The record format gains `keptDeleted` and an optional sealed `vectors` part, both versioned by the
record's `format` field.

## Costs

Assumptions, stated so they can be changed: everyone counted has backup on and Plus; each records
5 minutes a day (the figure in `recording-and-storage.md`, likely high for an average); figures are
a month, after a year of use, when storage has built up to about 0.9 GB a person. Storage keeps
growing after that, by about $0.014 a person a month each year at Standard prices.

| Piece              | 100 people         | 1,000 people                         | 10,000 people                              |
| ------------------ | ------------------ | ------------------------------------ | ------------------------------------------ |
| Render API         | Starter $7         | Standard $25                         | Two Standard $50, Pro workspace $25        |
| Render cron        | $1                 | $1                                   | $1                                         |
| Neon               | Free               | Launch, about $10 (12 h a day awake) | Launch, about $40 (always awake at 0.5 CU) |
| R2 storage         | 90 GB: about $1.20 | 900 GB: about $13                    | 9 TB: about $135 ($95 with audio in IA)    |
| R2 operations      | Free tier          | Free tier                            | About $5                                   |
| Resend             | Free               | Free                                 | Pro $20                                    |
| Logs and errors    | Free tiers         | Free tiers                           | Free tiers, or about $30                   |
| **Infrastructure** | **about $9**       | **about $50**                        | **about $280 to $310**                     |
| RevenueCat         | $0                 | about $33 if all revenue counts      | about $330                                 |

RevenueCat's line assumes everyone pays $39.99 a year (about $3.33 a month), so tracked revenue is
about $3,300 a month at 1,000 people and $33,000 at 10,000; the pricing page doesn't make clear
whether the 1% applies to all of it or only above $2,500.

Server transcription, if built, on top, for people who turn it on and send everything:

| Provider             | Per person a month (2.5 audio hours) | 1,000 people opted in |
| -------------------- | ------------------------------------ | --------------------- |
| Groq, large-v3 turbo | about $0.10                          | about $100            |
| Deepgram Nova-3      | about $0.65                          | about $645            |
| Phala, confidential  | about $0.90                          | about $900            |

Render bandwidth for passing audio through: about 72 MB a person a month, so 1,000 people opted
in is about 72 GB, around $7 over the Pro workspace's 25 GB.

## Privacy label

- **Without backup:** unchanged, Purchase History and User ID through RevenueCat.
- **With backup:** Email Address (linked, App Functionality). Apple's definition of "collect" is
  data the developer can access longer than needed to serve the request (58). Sealed audio and
  text arguably aren't accessible, but Apple's page says nothing about end-to-end encryption.
  Declare Audio Data and Other User Content as collected, linked, App Functionality, as
  `recording-and-storage.md` already suggests, until Apple says otherwise.
- **Server transcription:** Apple exempts data discarded right after serving a request (58), but
  an optional feature used on an ongoing basis after one opt-in must be declared. Audio Data is
  already declared for backup, so the label doesn't change; the privacy policy and the opt-in
  screen name Groq.
- `usesNonExemptEncryption` still needs settling before release, as `decisions.md` notes.

## Risks

- **Apple's model decides Oncesaid's quality on iPhone.** Accuracy, languages and timing
  granularity can change with iOS updates, for better or worse. Entries record their model, so a
  regression can be found and fixed by transcribing again.
- **Run granularity:** Apple describes time ranges on runs of text, not words. Oncesaid shares a
  run's time across its words, which is good enough for playback from a matched phrase. It hasn't
  been checked on long, real iPhone recordings (it's on the iPhone checklist).
- **A13 iPhones** get no words today. Until the fallback ships, the App Store description should
  say which phones write out words, or the minimum should exclude them.
- **Android is a large piece of native work** with no shared code for recording, transcription,
  embeddings or clips. Its on-device speed is unmeasured.
- **One key, no escrow.** People who lose every device and the recovery sheet lose the backup.
  iCloud Keychain sync reduces how often that happens; it doesn't remove it.
- **Vendor terms change.** A server provider's retention is a contract, not something Oncesaid can
  check. Zero retention as an account setting is the least fragile version of it.
- **RevenueCat's share** is the largest single cost at 10,000 people.

## Open questions for Naib

1. Is the opt-in server transcription wanted at all, or should Oncesaid say plainly that words are
   only ever written out on the phone? The second is simpler to explain and costs nothing.
2. For the A13 iPhones: build the WhisperKit fallback, or exclude those phones?
3. Is backup Plus only, or free in some form (the last 30 days, say)? The costs above allow
   either.
4. What happens to a backup when Plus ends: kept read-only for 12 months, as proposed, or another
   period?
5. A 50 GB backup limit: right, or none at all?
6. Android: which comes first, Android or a second iPhone device kept in step?
7. Crash reporting in the app: still none, or Sentry with the label change?
8. Change the R2 layout to `records/` and `audio/` before the first production upload, as
   proposed?

## Build plan

Each phase ships on its own and leaves the app working.

1. **Ready the backup for launch.** The R2 layout change; the deploy in `deployment.md`; the
   privacy label and policy text for backup; Plus checked on the server through the RevenueCat
   webhook and `entitlements`; the storage limit and `GET /v1/backup/usage`; logs shipped and an
   uptime check. Done when a TestFlight build backs up and restores against
   `api.oncesaid.app`.
2. **Sign in with Apple and Google.** `identities`, token checks, the Apple refresh token and its
   revocation on delete, adding a second way in. Done when each signs in on a phone and deleting
   the account revokes Apple's token.
3. **The key follows the person.** The synchronizable Keychain item, with the recovery sheet as
   the fallback; background copying with Wi-Fi only audio; record-first restore with audio on
   demand. Done when a second iPhone on the same Apple Account opens the backup without the code.
4. **Two devices in step.** The `seq` cursor and `since`, kept-moment merging, polling. Done when
   an entry recorded on one phone appears on the other and a delete on either holds.
5. **Ask at scale and older iPhones.** A seeded journal of five years; int8 vectors or native
   scoring, measured; sealed vectors in the backup; the `DictationTranscriber` check and, if
   needed, the WhisperKit fallback for A13 phones.
6. **Android.** Recording with a microphone foreground service, transcription through sherpa-onnx
   after measuring Parakeet and Whisper on two or three mid-range phones, live text from the
   system recogniser, embeddings, clips, Block Store for the key, RevenueCat for Play.
7. **Server transcription, only if decided.** The opt-in screen, `POST /v1/transcriptions`
   through Groq with zero retention, the allowance and `transcription_usage`, the comparison on
   the Moment screen. A test on consenting recordings (the seeded `say` audio, then Naib's own)
   against the on-device words before it ships.

## Sources

Read on 15 November 2026 unless dated otherwise.

1. Apple, `SpeechTranscriber`: developer.apple.com/documentation/speech/speechtranscriber
2. Apple Developer Forums, `isAvailable` false on A13 iPhones: developer.apple.com/forums/thread/806765; Apple DTS on device lists: developer.apple.com/forums/thread/802863
3. WWDC25 session 277, SpeechAnalyzer: developer.apple.com/videos/play/wwdc2025/277/
4. Argmax, "Apple and Argmax", 20 June 2025: argmaxinc.com/blog/apple-and-argmax
5. WhisperKit README and releases (v1.1.1): github.com/argmaxinc/WhisperKit; word timestamps per community docs at mintlify.wiki/argmaxinc/WhisperKit
6. WhisperKit Core ML models: huggingface.co/argmaxinc/whisperkit-coreml; Argmax paper: arxiv.org/html/2507.10860v1
7. Argmax pricing: argmaxinc.com/pricing; Android SDK announcement (read through search results): argmaxinc.com/blog/argmax-pro-sdk-for-android
8. whisper.cpp README: github.com/ggml-org/whisper.cpp; whisper.rn: github.com/mybigday/whisper.rn
9. VoicePing offline transcription benchmark, updated 21 September 2026: voiceping-landingpage-prod.pages.dev/en/blog/research-offline-speech-transcription-benchmark/
10. Android `SpeechRecognizer` and `RecognitionPart`: developer.android.com/reference/android/speech/SpeechRecognizer, developer.android.com/reference/android/speech/RecognitionPart
11. ML Kit GenAI Speech Recognition: developers.google.com/ml-kit/genai/speech-recognition/android
12. sherpa-onnx NeMo transducer models: k2-fsa.github.io/sherpa/onnx/pretrained_models/offline-transducer/nemo-transducer-models.html
13. Groq speech to text: console.groq.com/docs/speech-to-text
14. Groq data controls: console.groq.com/docs/your-data
15. Deepgram pre-recorded API: developers.deepgram.com/reference/speech-to-text/listen-pre-recorded
16. Deepgram models and languages: developers.deepgram.com/docs/models-languages-overview
17. Deepgram pricing: deepgram.com/pricing
18. Deepgram data: developers.deepgram.com/trust-security/your-data, developers.deepgram.com/docs/data-privacy-compliance
19. AssemblyAI word timestamps: assemblyai.com/docs/speech-to-text/pre-recorded-audio/word-level-timestamps
20. AssemblyAI languages: assemblyai.com/docs/getting-started/supported-languages
21. AssemblyAI pricing: assemblyai.com/pricing
22. AssemblyAI retention and training: assemblyai.com/docs/data-retention-and-model-training
23. OpenAI speech to text guide: developers.openai.com/api/docs/guides/speech-to-text
24. OpenAI pricing: developers.openai.com/api/docs/pricing
25. OpenAI data controls: developers.openai.com/api/docs/guides/your-data
26. Google Chirp 3: docs.cloud.google.com/speech-to-text/docs/models/chirp-3
27. Google Speech-to-Text pricing: cloud.google.com/speech-to-text/pricing
28. Google data logging: docs.cloud.google.com/speech-to-text/docs/data-logging
29. AWS Transcribe, how it works: docs.aws.amazon.com/transcribe/latest/dg/how-it-works.html
30. AWS Transcribe languages: docs.aws.amazon.com/transcribe/latest/dg/supported-languages.html
31. AWS Transcribe pricing: aws.amazon.com/transcribe/pricing/
32. AWS Transcribe FAQ: aws.amazon.com/transcribe/faqs/; AI services opt-out: docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_ai-opt-out.html
33. Speechmatics batch output: docs.speechmatics.com/speech-to-text/batch/output
34. Speechmatics pricing: speechmatics.com/pricing
35. Speechmatics security: docs.speechmatics.com/administration/security-and-compliance; retention terms (through search results): speechmatics.com/legal/data-retention-terms
36. Mistral, Voxtral Transcribe 2, 4 February 2026: mistral.ai/news/voxtral-transcribe-2; docs.mistral.ai/capabilities/audio_transcription
37. Mistral zero data retention: help.mistral.ai/en/articles/347612-can-i-activate-zero-data-retention-zdr
38. faster-whisper README: github.com/SYSTRAN/faster-whisper
39. RunPod, best GPU for Whisper, updated 15 October 2026: runpod.io/articles/guides/best-gpu-for-whisper
40. Modal pricing: modal.com/pricing; RunPod pricing: runpod.io/pricing; Modal cold starts: modal.com/docs/guide/cold-start
41. Phala pricing: phala.com/pricing
42. Tinfoil audio: docs.tinfoil.sh/guides/processing-audio; verification: docs.tinfoil.sh/cc/verifiability
43. Inscribe benchmark, reported 14 July 2026: get-inscribe.com/blog/apple-speech-api-benchmark.html
44. Render pricing and compute plans: render.com/pricing, render.com/docs/compute-plans
45. Fly.io, "We were wrong about GPUs": fly.io/blog/wrong-about-gpu/
46. Apple Newsroom, June 2026: apple.com/newsroom/2026/06/apple-aids-app-development-with-new-intelligence-frameworks-and-advanced-tools/; WWDC26 session 319
47. Cloudflare R2 pricing and lifecycles: developers.cloudflare.com/r2/pricing/, developers.cloudflare.com/r2/buckets/object-lifecycles/
48. expo-secure-store: docs.expo.dev/versions/latest/sdk/securestore/; source: github.com/expo/expo/blob/main/packages/expo-secure-store/ios/SecureStoreModule.swift
49. react-native-keychain: github.com/oblador/react-native-keychain
50. Android Block Store: developer.android.com/identity/block-store
51. Apple, offering account deletion: developer.apple.com/support/offering-account-deletion-in-your-app/
52. Google Sign-In for Android and iOS: developers.google.com/identity/sign-in/android/start-integrating, developers.google.com/identity/sign-in/ios/start-integrating
53. Google ID token verification: developers.google.com/identity/sign-in/ios/backend-auth
54. RevenueCat pricing: revenuecat.com/pricing/
55. Better Stack pricing: betterstack.com/pricing
56. Axiom pricing: axiom.co/pricing
57. Sentry pricing: sentry.io/pricing/; React Native data scrubbing: docs.sentry.io/platforms/react-native/data-management/sensitive-data/
58. Apple, App Privacy details: developer.apple.com/app-store/app-privacy-details/

Neon's prices (neon.com/pricing) and Resend's (resend.com/pricing) were also read on 15 November
2026: Neon Launch is $0.106 a CU-hour and $0.35 a GB month with no minimum; Resend Pro is $20 a
month for 50,000 emails.

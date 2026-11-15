# Recording and storage

How Oncesaid records your voice, keeps it on the phone, and backs it up to the cloud without the
phone ever depending on the network. This is a plan. Nothing here is built yet, and the points
marked **(verify)** are details I haven't confirmed against current documentation.

## The principle

The phone holds the real journal. Every entry is recorded, saved, transcribed and searchable on the
phone first, with no account and no connection. The cloud is a copy: it exists so a lost or
replaced phone doesn't lose years of entries, and so a second device can see the same journal. If
our servers were gone tomorrow, every journal would keep working.

The copy is end-to-end encrypted. Audio and transcripts are encrypted on the phone with a key we
never see, so the server stores files it can't read. That keeps the promise the design makes
("only this clip leaves your phone") true even with backup turned on.

## Recording

### What gets written

- **Format:** AAC-LC in an `.m4a` file, mono, 44.1 kHz, 64 kbps. That's about 0.48 MB a minute,
  or roughly 29 MB for an hour. Both platforms record and play it natively, and it shares and
  exports without conversion. Opus would be about 60% smaller at the same quality for speech, but
  support for recording it differs between iOS and Android, so it's better kept for the cloud copy
  later if storage costs ever matter.
- **Peaks for the waveform:** while recording, the app keeps about 50 loudness values a second
  and stores them beside the audio (a few KB an entry). The pen line on every screen draws from
  these, so lists never decode audio.
- **Word timings:** the transcript stores each word with its start and end time in the audio.
  That's what lets a search result start playing just before the words that matched, and what
  drives the words lighting up on the Moment screen.

### Crash-safe recording

A long entry must survive the app being killed, the phone running out of battery or a phone call.

- The recorder writes in segments of about 30 seconds, as 16-bit PCM in `.caf` files. Core Audio
  leaves a CAF's data length open until the file is closed, so a segment cut off by a kill or a
  dead battery still reads up to its last write, and at worst the last moment is lost. (An open
  AAC `.m4a` has no index until it's closed and can't be read at all, which lost whole segments.)
  When recording stops, the segments are encoded once into the entry's AAC `.m4a`; if the app
  died mid-entry, the next launch finds the segments and finishes the entry from them. PCM needs
  about 5.3 MB a minute while recording, so a recording starts only with 250 MB free.
- Saving after a stop runs under an iOS background task, so a join that starts with the screen
  locked, as at the 30 minute cap, isn't suspended partway through.
- An interruption (a call, Siri, another app taking the audio session) pauses the recording and
  keeps it, and the Record screen offers to continue or finish.
- Recording continues with the screen locked. On iOS that needs the `audio` background mode; on
  Android it needs a foreground service of type `microphone`, which shows a notification while
  recording (required since Android 14).
- Bluetooth and wired microphones work, and a route change mid-entry (AirPods taken out) carries
  on with the phone's microphone instead of stopping.

### Transcription

Recording and transcription run together, so the words appear as you speak (the faint text on the
Record screen), and the final transcript is ready the moment you stop.

- **iOS 26 and later:** Apple's `SpeechAnalyzer` with `SpeechTranscriber` runs fully on the
  device and can return a time range for each piece of text, which gives the word timings.
- **Android, and older iPhones:** Whisper through whisper.cpp (the `whisper.rn` package), which
  runs on the device and returns timestamps. It runs after recording rather than live, so on these
  phones the live text is either the system recogniser's rough version or absent. **(verify:**
  model size against speed on mid-range Android.**)**
- Because the audio is always kept, any entry can be transcribed again later with a better
  model, which matters for a journal people keep for years.

### Why a native module of our own

`expo-audio` can record, but we need three things at once from the same microphone stream: the
file, the loudness peaks and live audio fed to the transcriber. So the plan is a local Expo module,
`apps/app/modules/record`, built on `AVAudioEngine` on iOS and `AudioRecord` on Android. It
writes the segments, computes peaks and passes audio to the `transcribe` module. It's the
largest piece of native work in the app, and it's worth building and testing first, on real
phones, before anything else.

## Storage on the phone

- **Audio** lives in the app's documents folder, one folder per entry, named by the entry's id.
- **Everything else** lives in one SQLite database: entries, transcripts with word timings, the
  moments search uses (short overlapping passages of a few sentences, each with its time range),
  their embeddings for search by meaning (with `sqlite-vec`), collections and kept moments.
- **Ids** are ULIDs, created on the phone, so two devices can never create the same id and new
  entries never conflict.
- **File protection:** files use iOS's "complete until first unlock" protection, so recording
  and uploading can continue while the phone is locked, and the files are encrypted at rest once
  the phone restarts.
- **Device backups:** with cloud backup off, the journal still goes into the phone's own iCloud or
  Google backup like any app's documents. That's a real safety net for free users, though it
  doesn't help a second device and restores only as a whole phone.
- **Export:** "Export everything" writes a zip of the audio files plus a JSON file of the
  transcripts to the Files app or Drive. No account needed. Nobody should feel their voice is
  locked in.

Some rough sizes, at 64 kbps:

| Use              | Audio a year |
| ---------------- | ------------ |
| 2 minutes a day  | about 350 MB |
| 5 minutes a day  | about 0.9 GB |
| 15 minutes a day | about 2.6 GB |

Transcripts and embeddings add very little next to the audio.

## Cloud backup and sync

### Options considered

1. **iCloud through CloudKit.** It's free for us and uses the person's own iCloud storage, but it's
   iPhone only, needs its own native module, and gives us no way to bring Android in later.
2. **Our own small service** on the LingerCam stack (a Hono API on Render, Neon Postgres,
   Cloudflare R2 for files), with end-to-end encryption. It works on both platforms and reuses
   code and know-how we already have. It costs us storage, but little (below).
3. **The person's own Drive or iCloud Drive folder.** Fine as an export target, but it can't
   sync two devices reliably, so it stays as the export above.

The plan is option 2. It's built against a local API (November 2026) and not deployed yet; what
follows describes what the code does now, with the parts still to come marked.

### How it works

- **An account only for the cloud.** Recording and search never need one. Turning on backup
  asks you to sign in with an email code, LingerCam's: six digits, 10 minutes, five tries, a new
  one after 30 seconds. Apple and Google are drawn but hidden until their credentials and server
  verification exist.
- **Each entry is two sealed files.** Its record (times, words, transcript, the pen line's peaks
  and its kept moments, as JSON) and its audio are each encrypted on the phone and stored in R2.
  This replaces the earlier plan of keeping records in Postgres: one path for both parts is
  simpler, and a restore asks for signed URLs in batches of 50, so it isn't slower in practice.
  Postgres keeps the account's email, the wrapped key, and a list of entry ids with their
  versions and sizes, which is what syncing needs.
- **The phone keeps an outbox.** Triggers on `entries` and `kept_moments` queue an entry in the
  same write that finishes, changes or deletes it. Sending one builds its record, compares its
  fingerprint (a SHA-256 of the record) with the one last stored, and uploads only when it
  changed. Audio never changes once recorded, so it uploads once. A delete removes the files and
  leaves a marker. Copying runs while the app is open: on launch, when it comes back, shortly
  after a change and every 30 seconds after a failure. Nothing in the app waits for it.
  **Not built yet:** copying in the background with the app closed, and holding audio for Wi-Fi.
- **Uploads go straight to storage, like LingerCam's covers:** the API returns a signed PUT URL
  whose signature fixes the file's length, the phone sends the sealed bytes, then tells the API,
  which checks the sizes before listing the entry.
- **A new phone restores in one pass.** It lists the backup, then downloads each entry it has
  never had, oldest first, record and audio together, and writes it into the journal. Search
  moments and embeddings are rebuilt on the phone rather than downloaded, since they depend on
  the search model's version. **Later:** the record first and the audio on demand, which matters
  once a journal is gigabytes.
- **Conflicts are rare by design.** Entries are created on one phone and never merged. For the
  few things that can be edited on two devices (a title, a collection), each record carries a
  version and the latest edit wins. Deletes leave a marker so a deleted entry doesn't come back
  from another device.

### Encryption and the recovery sheet

- When backup is turned on for an account with no backup, the phone makes a random 256-bit key
  for the journal. Every record and audio file is sealed with it using XChaCha20-Poly1305 from
  `@noble/ciphers` (audited, plain TypeScript, in `packages/core/src/sealed.ts`), with a random
  nonce and the entry id and part bound in, before it leaves the phone. Sealing in JavaScript is
  slower than native code; on the simulator a restore of the 136 sample entries (about 6 MB)
  takes about a minute and a half, and it hasn't been measured on a phone yet.
- The key is kept in the iOS Keychain through `expo-secure-store`, readable after first unlock.
  **Limitation:** expo-secure-store can't mark an item as synchronizable, so the key doesn't
  travel through iCloud Keychain. It moves with an encrypted iPhone backup, and otherwise a new
  phone needs the recovery code. iCloud Keychain sync would need a small native module.
- The **recovery sheet** is a code of 24 characters (120 random bits) in six groups, shown once
  when the key is made and saved as an image. It wraps the key (HKDF-SHA256, then the same
  cipher), and the server stores only the wrapped key, with a key id so a different key can't
  replace it. Oncesaid doesn't keep the code; "Make a new recovery sheet" rewraps the key with a
  new one, and the old code stops working. This is the only path to a new phone, and later from
  iPhone to Android.
- The limitation has to be stated plainly in the app: if someone loses every signed-in device and
  the recovery sheet, we can't get their journal back, because we never had the key. Their
  account and the encrypted files still exist, but nobody can read them.

### What it costs us

R2 charges about $0.015 per GB each month and nothing for downloads. A person recording 5 minutes
a day adds about 0.9 GB a year, so after a year they cost about $0.014 a month in storage, and
after three years about $0.04. Even a heavy user stays far below a dollar a year. Requests and the
API's share of Render and Neon are small next to that. So cloud backup can sit in the paid tier
without the price having to cover storage.

### Privacy and the store labels

- Without backup, the app never sends recordings or transcripts anywhere. It isn't "Data Not
  Collected", though: RevenueCat is configured at launch and receives an anonymous app user id and
  the App Store purchase history, and data a third-party SDK collects counts as the app's. The
  label for the first release is **Purchases > Purchase History** and **Identifiers > User ID**,
  both for App Functionality and not used for tracking. Whether they count as linked to the
  person still needs checking against RevenueCat's own App Privacy guidance before submission.
- The journal is in Documents and isn't excluded from backup, so the iPhone's own iCloud Backup
  copies it when that is turned on. The app's privacy copy says so.
- With backup, the account email is collected and linked to the person. The journal itself is
  encrypted so we can't read it. The server can see how many entries there are, their sizes and
  when each was recorded, because entry ids are ULIDs that carry their time. **(verify:** how Apple's App Privacy guidance treats
  end-to-end encrypted user content; the label may still need "Audio Data" and "User Content"
  declared as collected, and it's better to over-declare than under-declare.**)**
- Deleting an entry deletes its files from R2 on the next sync. Deleting the account deletes
  everything on the server straight away, as LingerCam does.

## The order to build it

1. **The `record` module on real phones:** segments, interruptions, background recording,
   peaks. This carries the most risk.
2. **Local journal:** SQLite, transcription with word timings, moments and search. This is the
   whole free app, with no server.
3. **Export everything,** so nobody depends on us from day one.
4. **Cloud backup** with encryption and the recovery sheet, for one device. Built, not deployed.
5. **Restore** onto a new phone (built), then a second device at once and Android.

## Open questions

- Whether cloud backup is paid only, or free up to a limit (for example the last 30 days) so free
  users are protected too.
- Whether to keep the full-quality audio in the cloud or a smaller Opus copy, which halves storage
  but means re-encoding on the phone.
- The longest entry we allow. A cap (perhaps 30 minutes) keeps transcription and search moments
  manageable on older phones.

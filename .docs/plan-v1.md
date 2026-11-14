# Plan: v1

The contracts every builder of the first release follows. The product is decided (see
`decisions.md`); this file says how it's put together, who owns which file, and what each piece
promises the others. If something here turns out to be wrong, fix it here first, in the same
commit as the code, so the next builder reads the truth.

## Scope

- iPhone only, iOS 26.0 minimum. Android comes later behind the same module interfaces; nothing
  for Android is built now, and `app.config.ts` lists only `ios`.
- Local only: no account, no server, no network needed. The data is shaped so cloud backup can
  sync it later (ULID ids, `updated_at`, `deleted_at` tombstones), but no sync code is written.
- No analytics and no crash reporting. Nothing leaves the phone except a clip or an export the
  person chooses to share.
- Transcription is Apple's SpeechAnalyzer with SpeechTranscriber, on the device. No Whisper.
- Entries are capped at 30 minutes. Record shows a gentle note at 25 minutes and stops cleanly at
  30, keeping everything recorded.
- A 14-day free trial, then Oncesaid Plus. Without Plus, recording and Ask are locked, but every
  existing entry stays playable, shareable and exportable.

## What exists now

v1 is built: every screen, module and flow below is in place on `build/v1`, and
`.docs/architecture.md` has the current map. The rest of this section records what the setup step
left for the builders:

- Every dependency v1 needs, pinned for Expo SDK 58 (listed under "Dependencies").
- Four local Expo modules in `apps/app/modules/` (`record`, `transcribe`, `embed`, `clip`). Each
  has its config, podspec, a Swift module whose functions throw "isn't built yet", and a
  TypeScript entry that already declares the full contract below. `transcribe` depends on
  `record`'s pod and already compiles against its `LiveAudioTap`.
- Every route in `app/`, each picking a screen from `src/`. Unbuilt screens render
  `src/placeholder.tsx`, which is deleted once the last screen replaces it.
- `src/root.tsx` (the stack, with onboarding as a guarded route), `src/tabs.tsx` (the three tabs,
  default tab bar for now) and `src/startup.ts` (a stub that reports ready and onboarded).
- Kalam and Schibsted Grotesk embedded by the `expo-font` plugin, with their OFL licences, in
  `apps/app/assets/fonts/`. They're referred to by PostScript name, through `FONT` in
  `src/paper.ts`.

## Native modules

All four are Swift, iOS only, written with the Expo Modules API. Each TypeScript entry
(`modules/<name>/<name>.ts`) is the contract: the native side implements exactly what it
declares. A builder may extend a contract when the work shows a need, and updates this file and
the TypeScript entry in the same commit.

Shared conventions:

- File arguments are absolute paths, not `file://` URIs. JavaScript converts with
  `new File(...).uri` and strips the scheme before calling native code.
- Times are seconds as floating point numbers. Wall-clock times are milliseconds since 1970.
- Errors reject the promise with a message a person could read, since the screen may show it.
- Pods are named `Oncesaid<Name>` and the JavaScript module name is the same
  (`requireNativeModule("OncesaidRecord")`). Pods target iOS 26.0 and use Swift 5 language mode.

### record

Exported from `modules/record/record.ts` as `Recorder`.

```ts
getPermission(): Promise<"granted" | "denied" | "undetermined">;
requestPermission(): Promise<"granted" | "denied" | "undetermined">;
start(options: { entryId; directory; startedAt; maxSeconds; noticeSeconds }): Promise<void>;
pause(): Promise<void>;
resume(): Promise<void>;
stop(): Promise<Recording>; // { entryId, audioFile, peaksFile, duration, startedAt, endedBy }
discard(): Promise<void>;
getStatus(): { state: "idle" | "recording" | "paused" | "stopping"; elapsed; entryId? };
findUnfinished(root: string): Promise<Unfinished[]>;
finishUnfinished(directory: string): Promise<Recording>;
// events: level, elapsed, state, interrupted, segmentWritten, limit, route, stopped
```

How it works:

- **Engine.** `AVAudioEngine` with a tap on the input node. The session is
  `.playAndRecord` with mode `.spokenAudio` and options `.allowBluetoothHFP` and
  `.defaultToSpeaker`, activated on `start` and deactivated (with
  `.notifyOthersOnDeactivation`) after `stop`.
- **Format.** Segments are 16-bit PCM in `.caf`, mono, 44.1 kHz. The tap's buffers are
  converted to 44.1 kHz mono with `AVAudioConverter` when the input differs (Bluetooth HFP is
  16 kHz). A CAF stays readable up to its last write if the app is killed; an open AAC `.m4a`
  can't be read at all (see the 2026-11-14 entry in `decisions.md`).
- **Segments.** A new file `segments/0000.caf`, `0001.caf` and so on every 30 seconds of audio.
  Each is closed before the next opens. After closing a segment the recorder rewrites
  `manifest.json` atomically and emits `segmentWritten`.
- **Joining.** `stop` closes the open segment, then decodes the segments in order and encodes
  them once into `audio.m4a` (AAC-LC, 64 kbps), so word times don't drift over a long entry. It
  deletes `segments/` only after the joined file exists and its duration matches the sum of the
  segments to within 0.1 seconds. The manifest's state becomes `finished`.
- **Recovery.** `findUnfinished(root)` lists entry folders under `root` whose manifest state is
  `recording` or `paused`. `finishUnfinished(directory)` joins the closed segments (the open one,
  which may be truncated, is tried and skipped if `AVAsset` can't read it), writes the peaks and
  returns a `Recording` with `endedBy: "recovered"`. JavaScript calls both on launch, before the
  first screen, and then runs the ingest pipeline for each recovered entry.
- **Peaks.** One value for each 20 ms of audio (50 a second): the peak absolute sample in that
  window, mapped from -50 dBFS..0 dBFS to 0..1. They're appended to `peaks.bin` as one byte each
  (0 to 255) as they're made, so a crash keeps them. A 30 minute entry has 90,000 bytes of peaks.
  `level` events carry the newest values as 0..1 numbers about 10 times a second, plus `level`,
  a smoothed loudness for the record button.
- **Live audio for transcription.** Every converted buffer is handed to `LiveAudioTap.send` with
  its `sampleTime` in the file's timeline (paused time excluded). The transcribe module attaches
  a consumer before `start`. This stays native to native: audio never crosses the JavaScript
  bridge. `LiveAudioTap.end()` is called from `stop`, `discard` and when the cap is reached.
- **Interruptions.** On `AVAudioSession.interruptionNotification` (began), the recorder closes the
  current segment, enters `paused`, emits `interrupted` with a reason (`call`, `siri`,
  `otherAudio`, or `mediaReset` for a media services reset) and `canResume: true`. It never
  resumes on its own: the Record screen offers Continue or Finish. On a media services reset the
  engine is rebuilt before `resume` is allowed.
- **Background.** `UIBackgroundModes` includes `audio` (already in `app.config.ts`), so recording
  carries on with the screen locked. The session stays active while paused by an interruption so
  the app is allowed to resume.
- **Route changes.** On `routeChangeNotification` with `oldDeviceUnavailable` (AirPods taken out,
  a headset unplugged), the recorder restarts the engine on the new input without closing the
  entry, keeping one continuous timeline, and emits `route` with the new input's port name. A
  short gap is acceptable; losing the entry is not.
- **The cap.** `limit` with `kind: "notice"` fires once when the audio reaches `noticeSeconds`
  (1500). At `maxSeconds` (1800) the recorder stops itself exactly as `stop` would and emits
  `limit` with `kind: "reached"`, then `stopped` with the `Recording` (`endedBy: "limit"`).
  `stopped` fires after every stop, whichever side started it, so JavaScript has one place to
  pick up a finished recording.
- **File protection.** Entry folders are created with
  `FileProtectionType.completeUntilFirstUserAuthentication`, so recording continues while the phone
  is locked.

`manifest.json`, written only by native code:

```json
{
    "entryId": "01JC...",
    "startedAt": 1763070000000,
    "state": "recording",
    "segments": [{ "file": "segments/0000.caf", "seconds": 30.0 }],
    "seconds": 30.0
}
```

`state` is `recording`, `paused` or `finished`. There is no segments table in SQLite: native code
writes segments without JavaScript running, so the folder's manifest is the only record that
survives a crash, and recovery reads it directly.

### transcribe

Exported from `modules/transcribe/transcribe.ts` as `Transcriber`.

```ts
getPermission(): Promise<"granted" | "denied" | "undetermined" | "restricted">;
requestPermission(): Promise<...>;
localeStatus(locale: string): Promise<{ requested; resolved?; supported; installed }>;
installLocale(locale: string): Promise<void>; // events: installProgress { locale, fraction }
startLive(options: { entryId; locale }): Promise<void>;
finishLive(): Promise<Transcript>; // { words: { text, start, end }[], locale, model }
cancelLive(): Promise<void>;
transcribeFile(options: { file; locale }): Promise<Transcript>; // events: fileProgress
// events: volatile { text }, final { words }
```

How it works:

- **Model.** `SpeechTranscriber(locale:, transcriptionOptions: [], reportingOptions:
[.volatileResults], attributeOptions: [.audioTimeRange])` inside a `SpeechAnalyzer`. The locale
  comes from `SpeechTranscriber.supportedLocale(equivalentTo:)`; the app asks for the phone's
  current locale and falls back to `en-US`.
- **Assets.** `localeStatus` checks `SpeechTranscriber.installedLocales`.
  `installLocale` uses `AssetInventory.assetInstallationRequest(supporting:)` and
  `downloadAndInstall()`, reporting the request's `progress.fractionCompleted` as
  `installProgress` events about 4 times a second. Onboarding calls it; Record calls it again if
  the locale is still missing.
- **Permission.** `requestPermission` asks `SFSpeechRecognizer.requestAuthorization`, since the
  app already declares `NSSpeechRecognitionUsageDescription` and onboarding asks for it. Whether
  SpeechAnalyzer strictly requires this authorization is **(verify)**; asking keeps the app safe
  either way.
- **Live.** `startLive` creates the analyzer, picks
  `SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber])`, attaches a
  `LiveTranscription` consumer to `LiveAudioTap`, and converts each buffer to that format. Each
  input is an `AnalyzerInput(buffer:, bufferStartTime:)` whose start time comes from the
  buffer's `sampleTime`, so result times are in the entry's file timeline even across pauses.
  Volatile results are sent as `volatile` (the whole volatile text, replacing the last). Final
  results are split into words and sent as `final`, and kept natively. `finishLive` waits for
  the tap's end, calls `finalizeAndFinish(through:)` and resolves with every final word.
- **Words.** Each run of a result's `AttributedString` with an `audioTimeRange` becomes one word:
  text trimmed of whitespace, punctuation left attached (`"again."`), start and end in seconds.
  Runs without a time range are attached to the previous word's text. Words are sorted by start
  and never overlap (an end later than the next start is clipped to it).
- **From a file.** `transcribeFile` runs `analyzeSequence(from: AVAudioFile)` and
  `finalizeAndFinish(through:)`, emitting `fileProgress` as results arrive (the last result's end
  over the file's duration).
- **`model`.** `"apple.speechtranscriber/<resolved locale>"`. Stored on the entry, so an entry
  can be transcribed again later.

Measured on macOS 26.3 on 13 November 2026 (not on a phone): a 4.5 second `say` file transcribed
with one word per run and correct times. en-US turned "Mum" into "Mom", which matters for the
sample journal's expected transcripts.

**Dev harness.** `modules/transcribe/transcribe-harness.ts` exports `runTranscribeHarness({
locale?, text?, speed? })` for development builds. It asks for speech permission, checks the
locale (installing it if it's supported and missing), writes synthesized speech to
`Caches/transcribe-harness.caf` with `devSpeakToFile`, transcribes that file, then runs
`startLive`, plays the same file into the live session with `devFeedLive` (the recorder's tap
format, at twice real time by default) and `finishLive`. It resolves with a `HarnessReport`: each
step with `ok`, a detail line and its time in milliseconds, the words from both paths and how many
`volatile` and `final` events arrived. It never throws; a failed step ends the run and is the last
entry in `steps`. The merge step can call it from a button in the dev tools and show the steps.
`devSpeakToFile` and `devFeedLive` reject with "only available in development builds" in release.
The word logic has a Mac check beside it: `apps/app/modules/transcribe/check-words.sh`.

### embed

Exported from `modules/embed/embed.ts` as `Embedder`.

```ts
info(language: string): Promise<{ language; available; model; dimension }>;
prepare(language: string): Promise<void>;
embed(texts: string[], language: string): Promise<{ model; dimension; vectors: Float32Array }>;
```

**Decision: `NLContextualEmbedding`, mean-pooled.** Each text runs through
`NLContextualEmbedding(language:)`; the token vectors from `embeddingResult(for:language:)` are
averaged into one 512-value vector, which is returned as Float32. `vectors` holds every text's
vector back to back, so a batch crosses the bridge as one typed array.

Why this one over `NLEmbedding.sentenceEmbedding`:

- I compared both on macOS 26.3 with ten journal-like sentences and a few queries. Neither is a
  trained retrieval model, and both are weak. The contextual model, once vectors are centred on
  the journal's mean (see "Search"), ranked the right passage first for topical queries
  ("gardening and plants" scored 0.48 for the basil passage against 0.11 for the next), where
  the sentence embedding was closer and sometimes wrong ("What did my mother say about the
  garden?" scored a frying pan above the garden). That's a small test, not a benchmark.
- The contextual model covers many languages through a few script-level models; the sentence
  embedding covers a handful.
- Its cost is asset management: `prepare` calls `requestAssets()` when `hasAvailableAssets` is
  false. On this Mac the English assets were already present. On a phone without them, search
  falls back to keywords only until they arrive, and ingest leaves embeddings for later (see
  "Ingest").

`model` is `"apple.nlcontextual/<modelIdentifier>/mean"`, from the embedding's
`modelIdentifier`, so stored vectors from a different model are detected and rebuilt. Keyword
search carries exact recall; meaning search is a supplement. A bundled Core ML sentence model is
the upgrade path if meaning search proves too weak, and isn't part of v1.

### clip

Exported from `modules/clip/clip.ts` as `Clipper`.

```ts
exportVideo(options: { audioFile; start; end; frames: { image; start }[]; output }): Promise<ClipFile>;
trimAudio(options: { audioFile; start; end; output }): Promise<ClipFile>;
// events: progress { output, fraction }
```

- **Video.** 1080 by 1920, H.264, 30 fps, AAC audio copied from the source range. The app renders
  each frame as a PNG (the share card with the words lit up to that point) with
  `react-native-view-shot`; native code shows each frame from its `start` until the next one.
  Built with `AVAssetWriter` (a pixel buffer adaptor appending each still for its duration) and
  the audio range added from an `AVURLAsset` reader, or with an `AVMutableComposition` of a
  still-image track. Either is fine if the result plays in Messages and Photos.
- **Audio.** `trimAudio` uses `AVAssetExportSession` with the passthrough preset and a time range,
  writing `.m4a`.
- Clips are at most 30 seconds (`clipRange` in `packages/core/src/playback.ts` already enforces it
  on the JavaScript side). Outputs go in the cache directory, never the journal.

## The journal on disk

```
Documents/
  journal.db                 SQLite (expo-sqlite)
  entries/
    <entry id>/
      manifest.json          written by record
      segments/              only while recording or unfinished
      audio.m4a              the entry's audio
      peaks.bin              50 bytes a second
Caches/
  clips/                     share videos and trimmed audio, deleted after sharing
  exports/                   export zips, deleted after sharing
```

Paths in the database are relative to `Documents/` (`entries/<id>/audio.m4a`), so a restored
backup in a new container still resolves. `src/journal-files.ts` is the only place that builds
these paths.

## SQLite schema

Opened with `expo-sqlite` (`openDatabaseAsync("journal.db")`), WAL mode, foreign keys on.
Migrations are numbered SQL strings in `src/database.ts`, applied in order and tracked with
`PRAGMA user_version`. Times are milliseconds since 1970.

Tables that will sync later (entries, kept moments, settings) carry `created_at`, `updated_at`
and `deleted_at`. Deleting sets `deleted_at` and removes the entry's audio; the row stays as a
tombstone. Moments, their search index and embeddings are derived from an entry's words, are
rebuilt on each device and never sync, so they carry no sync columns and are deleted outright.

```sql
CREATE TABLE entries (
    id TEXT PRIMARY KEY,                 -- ULID
    created_at INTEGER NOT NULL,         -- when recording started
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    duration REAL NOT NULL DEFAULT 0,    -- seconds of audio
    status TEXT NOT NULL,                -- recording | transcribing | indexing | ready | failed
    status_detail TEXT,                  -- why it failed, for the dev tools and a retry
    title TEXT,                          -- set by the person; null shows the first line
    locale TEXT NOT NULL,
    transcriber TEXT,                    -- Transcript.model
    words TEXT NOT NULL DEFAULT '[]',    -- JSON array of { text, start, end }
    transcript TEXT NOT NULL DEFAULT '', -- joinWords(words), for display and export
    audio_path TEXT NOT NULL,            -- relative to Documents
    peaks_path TEXT NOT NULL
);
CREATE INDEX entries_by_day ON entries (deleted_at, created_at DESC);

CREATE TABLE moments (
    id TEXT PRIMARY KEY,                 -- ULID
    entry_id TEXT NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,           -- order within the entry
    first_word INTEGER NOT NULL,
    last_word INTEGER NOT NULL,
    start REAL NOT NULL,
    end REAL NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX moments_by_entry ON moments (entry_id, position);

CREATE VIRTUAL TABLE moments_search USING fts5 (
    text,
    content = 'moments',
    content_rowid = 'rowid',
    tokenize = 'porter unicode61 remove_diacritics 2'
);
-- Triggers keep moments_search in step with moments on insert and delete.

CREATE TABLE embeddings (
    moment_id TEXT PRIMARY KEY REFERENCES moments (id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    dimension INTEGER NOT NULL,
    vector BLOB NOT NULL                 -- Float32, little endian, dimension * 4 bytes
);

CREATE TABLE kept_moments (
    id TEXT PRIMARY KEY,                 -- ULID
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    entry_id TEXT NOT NULL REFERENCES entries (id),
    first_word INTEGER NOT NULL,
    last_word INTEGER NOT NULL,
    start REAL NOT NULL,
    end REAL NOT NULL,
    text TEXT NOT NULL                   -- a copy, so the list reads without the entry's words
);

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,                 -- JSON
    updated_at INTEGER NOT NULL
);
```

Words are stored as JSON on the entry rather than as rows: they're always read and written as a
whole entry, a 30 minute entry is about 4,500 words (roughly 150 KB of JSON), and one value is
simpler to sync later. Kept moments store word indexes and times instead of a moment id, because
moments are rebuilt (with new ids) whenever an entry is transcribed again.

Setting keys: `onboarded` (boolean), `trialStartedAt` (number), `locale` (string),
`devAccess` (`"real" | "trial" | "plus" | "expired"`, read only in development builds).

Ids come from `src/ids.ts`: `newId()` using `ulid`'s `monotonicFactory` with a PRNG built on
`expo-crypto`'s `getRandomValues`.

## Recording to searchable moments

`src/recorder.ts` drives a recording and `src/ingest.ts` turns it into moments. Each step writes
the entry's `status`, so a crash at any point resumes on next launch.

1. **Start.** `useRecorder().start()` checks access (`canRecord`), the microphone permission and
   the locale's assets, creates the id, inserts the entry with status `recording`, calls
   `Transcriber.startLive`, then `Recorder.start` with `maxSeconds: 1800`,
   `noticeSeconds: 1500`. Live text on Record is the final words (ink) followed by the volatile
   text (faint), merged by `liveText` in core.
2. **Stop.** `Recorder.stop()` (or the `stopped` event, when the cap ended it) then
   `Transcriber.finishLive()`. The entry gets its duration and
   status `transcribing`.
3. **Words.** If the live transcript has words, use them. If it's empty or failed, run
   `Transcriber.transcribeFile` on `audio.m4a`. If that fails too (no assets, no speech), the
   entry is saved with no words and status `ready`: it plays, it just isn't searchable, and Days
   shows "No words were picked up in this one." The entry's `words`, `transcript`, `locale` and
   `transcriber` are written, then status `indexing`.
4. **Moments.** In one transaction: delete the entry's moments (and so their search rows and
   embeddings), insert `moments(words)` from core with new ids. The FTS triggers index them.
5. **Embeddings.** `Embedder.embed` on the moments' text in batches of 32, storing each vector.
   If the language's model isn't available, skip this step; a later `reindex()` fills it in.
   Status `ready`.
6. **On launch** (`src/startup.ts`): finish unfinished recordings through
   `Recorder.findUnfinished` and `finishUnfinished`, then resume `ingest` for every entry not
   `ready` (and not deleted), oldest first, then embed moments that have no vector or a vector
   from a different model. None of this blocks the first screen: startup is ready once the
   database is open and migrated.

`ingest(entryId)` is idempotent and safe to call again for any entry.

## Search

`src/ask-index.ts` runs a query. The pure parts are in `packages/core`.

1. `queryTerms(query)` lowercases, splits into words, and drops stop words and question words
   ("what", "did", "say", "about", "my", "the", ...). "What did Mum say about the garden?"
   becomes `["mum", "garden"]`.
2. **Keywords.** `ftsQuery(terms)` builds an FTS5 query (`"mum"* OR "garden"*`). The SQL selects
   the matching moments of non-deleted entries with `bm25(moments_search)`, up to 200.
3. **Meaning.** The query's terms joined by spaces (or the raw query if every word was dropped) are
   embedded. The in-memory index holds every moment's vector, centred on the mean of all
   vectors and normalised (`centre` in core). Cosine similarity against every row, brute force.
   The index loads on the first Ask, as one `Float32Array` per field, and updates when ingest
   writes new vectors. At 5 minutes a day that's about 11,000 moments and 23 MB after a year;
   quantising or `sqlite-vec` is the path if journals grow far beyond that.
4. **Ranking.** `rank(keywordHits, meaningHits)` in core: keyword scores are normalised against
   the best hit in this query (bm25 is lower-is-better, so negated first) to 0..1; meaning hits
   below a similarity of 0.2 are dropped and the rest scaled 0.2..1 to 0..1. Score is
   0.6 × keyword + 0.4 × meaning. Overlapping moments from the same entry (moments overlap by
   half) keep only the best. Ties go to the newer entry. At most 20 results.
5. **Marks and quotes.** `markWords(words, firstWord, lastWord, terms)` returns the indexes of
   words whose stem matches a term. `quoteWindow(...)` picks up to 32 words around the first mark
   (or the moment's start). Marked words are drawn with the red wash and underline.
6. **Playback.** A result plays from `playFrom(words, matchStart)` in core: about 3 seconds
   before the first marked word, or before the moment's start when nothing is marked.

### Core additions

All in `packages/core/src/`, each with a test file beside it, added to `package.json` exports.
Signatures are the contract between the core builder and the app builders:

```ts
// limits.ts
export const ENTRY_MAX_SECONDS = 1800;
export const ENTRY_NOTICE_SECONDS = 1500;

// transcript.ts
export function appendFinal(words: readonly Word[], incoming: readonly Word[]): Word[];
export function liveText(
    finals: readonly Word[],
    volatile: string,
): { said: string; forming: string };
export function firstLine(words: readonly Word[], maxChars?: number): string;

// query.ts
export function queryTerms(query: string): string[];
export function ftsQuery(terms: readonly string[]): string;
export function stem(word: string): string;
export function markWords(
    words: readonly Word[],
    firstWord: number,
    lastWord: number,
    terms: readonly string[],
): number[];
export function quoteWindow(
    marks: readonly number[],
    firstWord: number,
    lastWord: number,
    max?: number,
): { first: number; last: number };

// vectors.ts
export function cosine(a: Float32Array, b: Float32Array): number;
export function mean(rows: readonly Float32Array[], dimension: number): Float32Array;
export function centre(vector: Float32Array, mean: Float32Array): Float32Array; // centred and normalised
export function toBytes(vector: Float32Array): Uint8Array;
export function fromBytes(bytes: Uint8Array, dimension: number): Float32Array;

// ranking.ts
export type KeywordHit = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    createdAt: number;
    bm25: number;
};
export type MeaningHit = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    createdAt: number;
    similarity: number;
};
export type Ranked = {
    momentId: string;
    entryId: string;
    firstWord: number;
    lastWord: number;
    score: number;
    keyword: number;
    meaning: number;
};
export function rank(
    keyword: readonly KeywordHit[],
    meaning: readonly MeaningHit[],
    limit?: number,
): Ranked[];

// peaks.ts
export function decodePeaks(bytes: Uint8Array): number[]; // 0..1
export function resample(peaks: readonly number[], count: number): number[];
export function penLine(peaks: readonly number[], width: number, height: number): string; // SVG path
export function peaksBetween(peaks: readonly number[], start: number, end: number): number[];

// year.ts
export type DayCell = { date: string; hasEntry: boolean; today: boolean };
export function recentDays(
    entryDays: ReadonlySet<string>,
    today: string,
    count?: number,
): DayCell[];
export function dayKey(time: number, timeZone?: string): string; // "2026-11-13"

// access.ts
export const TRIAL_DAYS = 14;
export type Access = {
    state: "trial" | "plus" | "expired";
    trialEndsAt: number;
    canRecord: boolean;
    canAsk: boolean;
};
export function access(input: { now: number; trialStartedAt: number; plusActive: boolean }): Access;

// archive.ts (the export's JSON, built from plain rows)
export function exportManifest(input: ExportInput): ExportManifest;
export function audioName(entry: { id: string; createdAt: number; timeZone?: string }): string;
```

`penLine` draws the design's pen line: points evenly spaced, alternating above and below the
centre line by each peak's height (see `wave()` in `.scratchpad/directions.html`).

## Screens and routes

| Route            | File in `app/`     | Screen in `src/`                | What it does                                                                |
| ---------------- | ------------------ | ------------------------------- | --------------------------------------------------------------------------- |
| `/` (Record tab) | `(tabs)/index.tsx` | `record.tsx` `Record`           | One tap records; words appear live; tap to finish, it saves itself.         |
| `/days`          | `(tabs)/days.tsx`  | `days.tsx` `Days`               | Recent days as squares, entries newest first with their pen line.           |
| `/ask`           | `(tabs)/ask.tsx`   | `ask.tsx` `Ask`                 | Search box, results as quote cards in your own voice.                       |
| `/entry/[id]`    | `entry/[id].tsx`   | `moment.tsx` `Moment`           | Plays with words lighting up. Params `start`, `first`, `last` for a moment. |
| `/share`         | `share.tsx`        | `share.tsx` `Share`             | Modal. Params `entry`, `first`, `last`. One moment as a captioned clip.     |
| `/kept`          | `kept.tsx`         | `kept.tsx` `Kept`               | Kept moments, newest first, each opening `/entry/[id]` at its range.        |
| `/settings`      | `settings.tsx`     | `settings.tsx` `Settings`       | Plus status, restore, language, export, privacy, terms, version, dev tools. |
| `/export`        | `export.tsx`       | `export.tsx` `ExportEverything` | Modal. Writes the zip with progress, then the share sheet.                  |
| `/paywall`       | `paywall.tsx`      | `paywall.tsx` `Paywall`         | Modal. Oncesaid Plus, prices, trial terms, restore, terms and privacy.      |
| `/onboarding`    | `onboarding.tsx`   | `onboarding.tsx` `Onboarding`   | Shown until `onboarded`. Three short pages, then microphone and speech.     |
| `/dev`           | `dev.tsx`          | `dev-tools.tsx` `DevTools`      | Development builds only (guarded in `root.tsx`).                            |

Screen notes:

- **Tab bar.** Fixed at the bottom, three round 44 pt icon buttons with labels under them
  (Record, Days, Ask). Each button has a 1.5 pt ink outline on the sheet; the open tab is filled
  ink with the icon in the sheet colour. Record's icon keeps its red dot. Content scrolls under
  the bar, which sits on a soft fade from transparent to the sheet over about 22 pt. Icons are the
  `TAB_ICONS` paths from the design file.
- **Record.** Kicker with the date, "Go on, I'm listening." in Kalam, the timer in red, the live
  text (said in ink, forming in faint), the pen line drawing from `level` events, the 92 pt round
  record button (red rounded square while recording, dashed red ring turning slowly), and the
  hint "Tap to finish. It saves itself." At 25 minutes, a gentle note under the timer:
  "Five minutes left in this entry. It stops and saves at 30 minutes." At 30 minutes it stops
  and saves like a tap would, and says "That's 30 minutes, so this entry is saved. Tap to start
  another." After an interruption: "Recording paused for a call." with Continue and Finish.
  Without Plus, the button opens the paywall. Days and Ask stay usable.
- **Days.** Kicker "38 entries since September" (count and first month), title "Days", the
  squares grid (14 columns, the most recent 70 days, shaded by how many entries a day has, today in
  red; tapping it expands to the whole year), then entries: date and time and length in labels,
  the first line in Kalam, and the pen line from the entry's peaks. Days header has round icon
  buttons for Kept and Settings. Long-press an entry to delete it (with a confirm).
- **Ask.** Kicker "Search your voice", title "Ask your journal", a rounded search box, "3 moments
  in your own voice", then result cards: when (date, and time into the entry), the quote with
  marked words, and a pen line of the moment's range. The round ink play button floats top-right
  in the card and the quote wraps around it (an absolutely positioned button plus a spacer `View`
  the size of the button at the start of the quote's first line). Tapping play plays in place
  from `playFrom`; tapping the card opens `/entry/[id]`. While searching, a red streak runs along
  a grid line. Without Plus, the search box opens the paywall.
- **Moment.** Kicker with the entry's date and time, a title (the entry's title, or the first
  line), the passage with words lighting up (said in ink, the current word with the red wash,
  to come in faint), the pen line with the played part in red, the time labels, then the controls:
  Full on the left, the 64 pt play button centred, Keep on the right, both side buttons the same
  width with an icon and label. Full plays the whole entry from the start; Keep saves the moment
  to `kept_moments` and turns into "Kept". A share icon button in the header opens `/share`.
- **Share.** "Share this moment", the card (grid background at 16 pt, 2 pt ink outline, 18 pt
  corners, solid 6 pt ink offset shadow, the quote in Kalam bold, the pen line, "0:14 clip with
  captions" and "Oncesaid"), "Only this clip leaves your phone." and the "Send clip" button, which
  renders the frames, calls `Clipper.exportVideo` and opens the share sheet. A secondary
  "Send audio only" uses `trimAudio`.
- **Paywall.** States the price and period for each plan, that the first 14 days are free, that
  the subscription renews automatically until cancelled in Settings at least 24 hours before the
  period ends, Restore Purchases, and links to Terms of Use and the Privacy Policy. It never hides
  the close button.
- **Onboarding.** Three short pages: what Oncesaid does, that everything stays on the phone, then
  the permissions page, which asks for the microphone and speech recognition and starts the
  locale's model download with progress. Done sets `onboarded` and `trialStartedAt` (if unset).

All visible text follows `~/.claude/writing-voice.md`: plain, warm, precise, no em dashes. Every
pressable has an `accessibilityLabel` and a `testID` (kebab case, such as `record-button`,
`tab-days`, `ask-input`, `result-0-play`, `moment-keep`, `share-send`, `paywall-restore`,
`dev-load-sample`) so Maestro flows can find it.

## Purchases

- `src/purchase.ts` defines the layer and picks the implementation:

    ```ts
    export type PlusPlan = {
        id: string;
        period: "month" | "year";
        price: string;
        placeholder: boolean;
    };
    export type PlusStatus = {
        active: boolean;
        productId: string | null;
        expiresAt: number | null;
        willRenew: boolean;
    };
    export type PurchaseLayer = {
        configure(): Promise<void>;
        status(): Promise<PlusStatus>;
        plans(): Promise<PlusPlan[]>;
        buy(planId: string): Promise<PlusStatus>;
        restore(): Promise<PlusStatus>;
        onChange(listener: (status: PlusStatus) => void): () => void;
    };
    export const purchases: PurchaseLayer; // RevenueCat when the key is set, the stub otherwise
    ```

- `src/purchase-revenuecat.ts` uses `react-native-purchases` with
  `process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY`, entitlement `"plus"` and the current offering's
  monthly and annual packages. No user id is set: RevenueCat's anonymous id is enough without an
  account.
- `src/purchase-stub.ts` keeps state in memory and the `settings` table, offers the placeholder
  plans (`oncesaid_plus_monthly` at $4.99 a month and `oncesaid_plus_yearly` at $39.99 a year,
  marked `placeholder: true`, with a comment saying the real prices come from App Store Connect),
  and makes `buy` and `restore` succeed after a short delay.
- `src/access.ts` exports `useAccess(): Access`, combining `trialStartedAt`, the purchase status
  and, in development builds only, the `devAccess` override, through `access()` in core.
- **The trial is the app's own:** 14 days from finishing onboarding, with no payment details. The
  App Store products may also carry an introductory offer later; an active entitlement in that
  trial counts as Plus. Removing the app removes the journal and the trial date with it.
- **Rules.** `canRecord` and `canAsk` are true in `trial` and `plus`. In `expired`, Record and Ask
  open the paywall, and everything else works: Days, playing, Moment, Keep, Share, Export,
  Settings and deleting. Nothing ever blocks access to existing recordings.

## Export everything

`src/archive.ts` writes `Caches/exports/oncesaid-export-YYYY-MM-DD.zip` with `fflate`'s streaming
`Zip`, reading each audio file in chunks through `expo-file-system`'s `File.open()` handle, so
memory stays flat however large the journal is. Audio is stored without compression
(`ZipPassThrough`, since AAC is already compressed); JSON and the readme are deflated.

```
oncesaid-export-2026-11-13.zip
  README.txt                   what the files are, in plain words
  journal.json
  audio/2026-11-13_2242_01JC....m4a
```

`journal.json`:

```json
{
    "format": "oncesaid-export",
    "version": 1,
    "exportedAt": "2026-11-13T22:50:00.000Z",
    "app": "0.1.0",
    "entries": [
        {
            "id": "01JC...",
            "createdAt": "2026-11-13T22:42:00.000Z",
            "updatedAt": "...",
            "duration": 241.3,
            "title": null,
            "locale": "en-US",
            "transcriber": "apple.speechtranscriber/en_US",
            "audio": "audio/2026-11-13_2242_01JC....m4a",
            "transcript": "Long day at the studio...",
            "words": [{ "text": "Long", "start": 0.0, "end": 0.3 }]
        }
    ],
    "kept": [{ "id": "...", "entryId": "...", "start": 192.4, "end": 206.1, "text": "..." }]
}
```

Deleted entries are left out. The export screen shows progress (bytes written over total) and
then opens the share sheet through `expo-sharing`, so the person picks Files, AirDrop or anything
else. The zip is deleted after the sheet closes.

## Development tools

`src/dev-tools.tsx`, reachable from Settings only when `__DEV__` is true:

- **Plus state:** Real, Trial, Plus, Expired. Writes `devAccess`.
- **Trial started:** set `trialStartedAt` to now, 13 days ago or 15 days ago.
- **Load sample journal:** imports the fixture entries.
- **Clear journal:** deletes every entry, file and setting except `devAccess`.
- **Reset onboarding.**
- A read-only list of entries with their status and status detail.

### Fixture audio

`apps/app/fixtures/` holds the sample journal, used only by development builds:

- `make-fixtures.sh` generates about eight short entries (10 to 40 seconds each, different
  topics, including the garden, the lake and pancakes from the design so Ask has something to
  find) with `say -v Samantha` and converts each with
  `afconvert -f m4af -d aac@44100 -c 1 -b 64000` to `fixtures/audio/<name>.m4a`.
- `transcribe-fixtures.swift` runs SpeechTranscriber on macOS over each file and writes
  `fixtures/transcripts/<name>.json` (the expected words with times). That's how the stored
  transcripts are made; nobody types timings by hand.
- `fixtures/sample-journal.json` lists each entry's file, transcript and how many days ago it was
  recorded, spread from January to the day before today, some days with two to four entries, so
  the squares fill in with every shade. `make-sample-files.mjs` writes `fixtures/sample-files.ts`
  from it, the static requires Metro needs to bundle each entry's files.

`make-fixtures.sh` also writes each entry's peaks in the `peaks.bin` format to
`fixtures/peaks/<name>.bin` (from the AIFF `say` produces, before conversion). `src/sample-journal.ts`
copies each audio and peaks file into a new entry folder, inserts the entry and runs ingest. Ingest tries real
`Transcriber.transcribeFile` first, which is the point: it exercises SpeechAnalyzer on the
simulator. If that fails (the simulator can't install the model, or returns nothing), it uses the
stored transcript and marks the entry's `transcriber` as `"fixture"` so the dev tools show which
path ran. Whether SpeechAnalyzer works on the iOS 26.5 simulator is **(verify)**.

Fixture files are required only from `fixtures/sample-files.ts`, which only `src/sample-journal.ts`
imports, and that is imported only behind
`if (__DEV__)` in the dev tools. The fixtures builder confirms with `npx expo export --platform
ios` (production) that no fixture `.m4a` is in the output, and changes the approach if one is.

## Dependencies

Added in the setup step, so no builder needs to edit `package.json`:

| Package                  | Version  | Used for                                    |
| ------------------------ | -------- | ------------------------------------------- |
| `expo-sqlite`            | ~58.0.17 | The journal database, with FTS5             |
| `expo-audio`             | ~58.0.12 | Playback (recording is the `record` module) |
| `expo-file-system`       | ~58.0.13 | Entry folders, export streaming             |
| `expo-sharing`           | ~58.0.23 | Share sheet for clips and exports           |
| `expo-font`              | ~58.0.12 | Embeds Kalam and Schibsted Grotesk at build |
| `expo-build-properties`  | ~58.0.12 | iOS deployment target 26.0                  |
| `expo-crypto`            | ~58.0.8  | Random bytes for ULIDs                      |
| `expo-haptics`           | ~58.0.8  | A tap on record start and stop              |
| `expo-web-browser`       | ~58.0.8  | Terms and privacy links                     |
| `expo-splash-screen`     | ~58.0.14 | Sheet-coloured splash                       |
| `expo-system-ui`         | ~58.0.7  | Root background colour                      |
| `expo-asset`             | ~58.0.21 | Fixture audio in development builds         |
| `react-native-svg`       | 15.16.0  | Pen line, icons, squares                    |
| `react-native-view-shot` | 6.1.1    | Rendering share card frames to PNG          |
| `react-native-purchases` | 10.16.0  | RevenueCat (matches LingerCam)              |
| `fflate`                 | 0.8.3    | Streaming zip for Export everything         |
| `ulid`                   | 3.0.2    | ULID ids                                    |

`npx expo install --check` still reports `react-native-safe-area-context` 5.10.1 against an
expected ~5.11.1. That pin lives in the workspace catalog shared with LingerCam and Smallwares, so
it was left as it is; the app builds and runs with it.

If a builder needs another package, they say so in their result instead of adding it, and the
next merge step adds it.

## Who owns which file

Shared files change only in the setup step or a merge step: the root and app `package.json`,
`pnpm-lock.yaml`, `pnpm-workspace.yaml`, `app.config.ts`, everything in `app/`,
`src/root.tsx`, `eslint.config.js`, `tsconfig*.json`, `.docs/plan-v1.md`
(builders append notes under "Builder notes" below only), `.docs/decisions.md`.

| Builder         | Owns                                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| record          | `apps/app/modules/record/**`                                                                                                                                                                                                                                       |
| transcribe      | `apps/app/modules/transcribe/**`                                                                                                                                                                                                                                   |
| embed and clip  | `apps/app/modules/embed/**`, `apps/app/modules/clip/**`                                                                                                                                                                                                            |
| core            | `packages/core/**` (including its `package.json` exports)                                                                                                                                                                                                          |
| paper kit       | `src/paper.ts`, `src/tabs.tsx`, `src/tab-bar.tsx`, `src/icons.tsx`, `src/icon-button.tsx`, `src/sheet.tsx` (grid page with the scroll fade), `src/pen-line.tsx`, `src/squares.tsx`, `src/said-text.tsx` (words with marks or karaoke states), `src/ink-button.tsx` |
| journal         | `src/database.ts`, `src/journal.ts` (queries and hooks for entries and kept moments), `src/journal-files.ts`, `src/ids.ts`, `src/settings.ts`, `src/startup.ts`, `src/recorder.ts`, `src/ingest.ts`, `src/ask-index.ts`                                            |
| purchases       | `src/purchase.ts`, `src/purchase-revenuecat.ts`, `src/purchase-stub.ts`, `src/access.ts`, `src/paywall.tsx`                                                                                                                                                        |
| record and days | `src/record.tsx`, `src/days.tsx`, `src/moment.tsx`, `src/player.ts` (expo-audio playback with the current word index)                                                                                                                                              |
| ask and share   | `src/ask.tsx`, `src/share.tsx`, `src/share-card.tsx`, `src/share-clip.ts`, `src/kept.tsx`                                                                                                                                                                          |
| settings        | `src/settings.tsx`, `src/onboarding.tsx`, `src/export.tsx`, `src/archive.ts`, `src/dev-tools.tsx`, `src/sample-journal.ts`, `apps/app/fixtures/**`                                                                                                                 |

The order that keeps builders from waiting on code that doesn't exist yet:

1. **First, in parallel:** record, transcribe, embed and clip, core, paper kit, purchases. None of
   them imports another's unfinished code (purchases uses `access()` from core; until core merges
   it may keep a local copy and swap the import at merge).
2. **Then:** journal, which needs core.
3. **Then, in parallel:** record and days, ask and share, settings. They use the paper kit, the
   journal and the module contracts.
4. **Then QA** on the simulator with Maestro, using the sample journal and the dev tools.

A builder who finds a contract wrong changes it in their own files, records the change under
"Builder notes" and keeps the TypeScript entry or core signature the single source of truth.

## Checks

- `pnpm check` (prettier, eslint, typecheck, Vitest) is green before every commit.
- Native builders also build for the simulator: `cd apps/app && npx expo prebuild --platform ios
--clean` when native config changed, then
  `xcodebuild -workspace ios/Oncesaid.xcworkspace -scheme Oncesaid -configuration Debug -sdk
iphonesimulator -destination 'platform=iOS Simulator,name=Oncesaid iPhone 17 Pro' build`.
- Metro runs on 8163 (`pnpm --filter app start`). The simulator is "Oncesaid iPhone 17 Pro"
  (iPhone 17 Pro, iOS 26.5).
- The simulator has no real voice to record. Recording itself, interruptions, route changes and
  the locked screen are tested on a real iPhone; the simulator covers everything that the sample
  journal can reach.

## Builder notes

Builders add dated notes here when a contract changes or something needs the next builder's
attention.

### 2026-11-13: record

The `record` module is built to the contract above, with these changes and findings.

- **Joining re-encodes when there's more than one segment.** A passthrough join keeps each
  segment's AAC priming behind an edit list. AVPlayer honours it, but `AVAudioFile` doesn't: on
  macOS 26.3 a passthrough join of three segments read as 65.15 seconds with about 67 ms of
  silence at each join, against 65.02 seconds in AVPlayer. Over a 30 minute entry (60 segments)
  that's about 4 seconds of drift for any word times that come from `transcribeFile`, which
  reads through `AVAudioFile`. Passthrough also refused to write several AAC segments into an
  `.m4a` container at all. So several segments are decoded in order with `AVAssetReader` and
  written once as AAC 64 kbps mono 44.1 kHz with `AVAssetWriter`, which gives one timeline for
  every reader. One segment (any entry under 30 seconds with no pause) is copied as it is. A full
  30 minute join took 4.1 seconds on an M-series Mac; it hasn't been timed on a phone yet, and
  Record should show the `stopping` state as "Saving" while it runs.
- **Interruption reasons.** `call` comes from CallKit's `CXCallObserver`. iOS doesn't say when
  Siri took the microphone, so Siri arrives as `otherAudio`; `siri` stays in the type but isn't
  sent. A new reason, `storage`, means a segment couldn't be written (the phone is full). It comes
  with `canResume: false`, so Record should offer Finish only.
- **Pausing closes the segment**, for `pause()` as well as interruptions, so every pause leaves a
  complete file on disk.
- **`stop()` during the cap.** If the cap is already stopping the entry, `stop()` waits for it and
  returns the same `Recording` (its `endedBy` is `limit`). If joining fails, `stop()` rejects,
  the segments and manifest stay, and `findUnfinished` reports the entry on the next launch.
- **`start()` refuses** when a recording is going, without microphone permission, with less than
  50 MB free, or when the folder already has a `manifest.json` (a finished entry is never
  recorded over).
- **Manifest `failed`.** `finishUnfinished` on a folder with nothing readable marks the manifest
  `failed` and rejects, so `findUnfinished` doesn't report it again. JavaScript should mark that
  entry `failed` (or delete it). Calling `finishUnfinished` on an already finished folder returns
  its recording again.
- **`peaks.bin` is exactly `ceil(duration × 50)` bytes** after joining: trimmed when a truncated
  last segment was dropped, padded with zeros if short.
- **`findUnfinished` leaves out the entry being recorded**, and both recovery calls accept a
  `file://` URI as well as a plain path.
- **Error messages.** Expo wraps a rejection as "Calling the 'start' function has failed →
  Caused by: …". `recordErrorMessage(error)` in `record.ts` returns only the recorder's sentence,
  which is written to be shown on screen.

What was checked:

- The disk path (segments, manifest, peaks, joining, recovery with a truncated open segment, an
  unreadable folder, a full 30 minute entry) by compiling `EntryFolder`, `SegmentJoiner`,
  `PeakMeter`, `Take` and `RecordFailure` into a macOS command line driver.
- The whole module on the "Oncesaid iPhone 17 Pro" simulator (iOS 26.5) with the harness below:
  every `runRecordHarness()` step passed, and a recording killed after 40 seconds with
  `xcrun simctl terminate` was found and finished by `recoverRecordHarness()` (30.1 seconds from
  the closed segment; the open one was skipped).
- Not checked, because they need a phone: interruptions by a real call, route changes, recording
  with the screen locked, and joining time on a phone.

**Harness.** `apps/app/modules/record/record-harness.ts`, for development builds only. It
records into `Documents/record-harness/`, outside the journal, and never touches the database.

- `runRecordHarness({ long?: boolean })` records 4 seconds, pauses, resumes for 2, stops, and
  checks the duration, the audio file, the peaks size, the events and the state order. It also
  checks that a second `start`, a `stop` while idle and recording over a finished folder are
  refused, that `discard` deletes the folder, and runs the cap scaled down to 6 seconds with a
  notice at 3. With `long: true` the first recording runs 65 seconds so segments roll over.
  Resolves with `{ ok, steps: { name, ok, detail }[] }`.
- `startCrashRecording()` starts a recording and leaves it going. Kill the app after at least 35
  seconds, relaunch, then call `recoverRecordHarness()`, which finds and finishes it.
- `clearRecordHarness()` deletes the folder.

The settings builder can add a "Recorder check" row to `dev-tools.tsx` that calls
`runRecordHarness()` and lists the steps. Grant the simulator the microphone first with
`xcrun simctl privacy booted grant microphone app.oncesaid`; the simulator records from the
Mac's input, so the audio may be silence, which is fine for these checks.

### 2026-11-13: transcribe

- **Simulator.** In a process spawned on the "Oncesaid iPhone 17 Pro" simulator (iOS 26.5),
  `SpeechTranscriber.isAvailable` is false, `supportedLocales` is empty, and analysis fails with
  "Audio format is not supported". So on the simulator `localeStatus` reports
  `supported: false`, and `startLive`, `transcribeFile` and `installLocale` reject with
  `ERR_UNAVAILABLE` ("This phone can't turn speech into text on the device."). The sample journal
  will take its stored-transcript path there. That was a command-line process rather than the app,
  so the harness above is how the merge step confirms it in the app.
- **Mac.** The same Swift (with stub `ExpoModulesCore` and `OncesaidRecord` modules) ran on macOS
  26.3: file and live transcription of a 5.2 second synthesized passage gave the same 18 words,
  with times within 0.06 seconds of each other, 26 `volatile` and 2 `final` events, and no
  speech authorization requested. Whether the phone needs `SFSpeechRecognizer` authorization is
  still unconfirmed; onboarding asks anyway.
- **Installed.** `localeStatus` and the checks before `startLive` and `transcribeFile` use
  `SpeechTranscriber.installedLocales`, as planned, rather than `AssetInventory.status`: on the Mac,
  `status` said `supported` for an en-US model that was installed and working.
- **Missing model.** `startLive` and `transcribeFile` don't download anything. They reject with
  `ERR_NOT_INSTALLED` and a message naming the language, and the app calls `installLocale`.
- **Error codes.** Rejections carry a `code` as well as the readable message: `ERR_UNAVAILABLE`,
  `ERR_UNSUPPORTED`, `ERR_NOT_INSTALLED`, `ERR_INSTALL`, `ERR_NO_SPACE`, `ERR_NO_FILE`,
  `ERR_UNREADABLE`, `ERR_NO_LIVE`, `ERR_FORMAT`, `ERR_TRANSCRIBE` and `ERR_DEV_ONLY`.
- **Live.** `finishLive` waits up to 5 seconds for the recorder to end the tap, then ends it
  itself, and uses `finalizeAndFinishThroughEndOfInput()` once the input has ended (the same
  result as `finalizeAndFinish(through:)` without rounding the end time). If the analyzer failed
  part way, `finishLive` rejects rather than returning part of the entry, so ingest transcribes the
  whole file. With no audio at all it resolves with no words. `startLive` while a session is
  running cancels the old one. Each `final` event is followed by `volatile` with empty text, so
  the faint text never repeats words that just became final.
- **Timeline.** Converted buffers are stamped from a running count of output frames, re-anchored
  to the recorder's `sampleTime` whenever it jumps, so the analyzer sees one gapless timeline.
- **Words.** A timed run holding several words shares its time between them by length. Untimed
  text that follows a word directly (punctuation) joins it; untimed words after a space become
  words with no length at the previous word's end. Times are rounded to the millisecond.
- **Locale tags.** `Transcript.locale` and `model` use BCP 47 tags: `"en-US"` and
  `"apple.speechtranscriber/en-US"` (the export example above shows `en_US`).
- **Contract additions.** `devSpeakToFile` and `devFeedLive` in `transcribe.ts`, for the harness.

### embed and clip, 13 November 2026

**Contract changes.** Both TypeScript entries are still the source of truth.

- `Embedder.info().available` now means the model loads and can embed, not only that its assets
  are present. `info` tries to load the model and, when it can't, returns `available: false` with
  a new optional `reason` (readable text). A load failure is remembered so later calls don't
  retry; `prepare` clears it, requests the assets again and retries once.
- `info().language` is the code the model was found for (`"en"` for `"en-US"`). Tags are tried
  whole and then with subtags dropped from the end (`zh-Hans-CN`, `zh-Hans`, `zh`).
- An empty or whitespace-only text gets a vector of zeros instead of failing the batch. Core's
  `cosine` and `centre` need to handle a zero vector (return 0, not `NaN`).
- `Embedder` is a plain object wrapping the native module, so callers don't change. Native code
  returns the vectors as a `Uint8Array` of Float32 bytes, and `embed.ts` views them as a
  `Float32Array`, copying only when the bytes aren't 4-byte aligned. `embed([])` resolves with an
  empty array without calling native code.
- `Clipper.exportVideo` and `trimAudio` clamp the range to the audio's length, reject a range
  longer than 30 seconds (with 0.05 s of allowance for word boundaries), create missing output
  folders, replace an existing file and leave no file behind when they fail. `ClipFile.duration`
  is read back from the written file.
- The video's audio is decoded from the source range and re-encoded as AAC (mono, 44.1 kHz,
  96 kbps). Copying the AAC packets would cut on a packet boundary, about 23 ms out; re-encoding
  makes the cut sample accurate and costs little for 30 seconds. `trimAudio` stays passthrough.
- Video is 1080 by 1920 H.264 High at a steady 30 fps, with the `moov` atom at the front. A card
  that isn't 1080 by 1920 is fitted inside the frame on the sheet colour.
- New and development builds only: `Clipper.makeTestMedia(directory, seconds, cards)` writes a
  tone track (a new pitch each second) and numbered cards. It rejects in release builds.

**Errors.** Every rejection is a sentence a person can read: missing or unreadable audio, a range
outside the audio, a clip over 30 seconds, no cards or an unreadable card, not enough free space
(checked before writing, and mapped from out-of-space errors), and the export stopping because the
app left the screen. The hardware video encoder stops in the background, so Share should keep the
person on the screen while it renders.

**Meaning search doesn't run on the simulator.** On the iOS 26.5 simulator, `NLContextualEmbedding`
reports its English assets present but `load()` fails with "Embedding model requires
compilation", even after asking for the assets again. The same code works on macOS 26.3 (512
values a vector, a batch of four short passages in under 0.1 s). So on the simulator `info`
returns `available: false`, ingest should skip embeddings, and Ask is keyword only. Meaning search
needs checking on a real iPhone **(verify)**. Ingest and Ask must check `info().available`
rather than assume the model loads.

**Harnesses.** Both are plain async functions, for the dev tools to import behind `__DEV__`:

- `runEmbedHarness(language = "en-US")` in `modules/embed/embed-harness.ts` calls `prepare` and
  `info`, embeds four journal-like passages plus an empty text, and ranks them against four
  queries using vectors centred on the passages' mean. It reports `info`, `prepareError`,
  `embedError`, `msPerPassage`, `emptyTextIsZero`, each query's scores and `correct` (out of 4).
  On the simulator it reports `available: false` with the reason above.
- `runClipHarness(audioFile?)` in `modules/clip/clip-harness.ts` makes test media in
  `Caches/clips/harness/`, exports a 6 second video (seconds 2 to 8, four cards 1.5 s apart) and a
  6.5 second audio trim, then checks four failure cases. It reports each file, duration, time
  taken and the number of progress events, plus `ok`. Pass an entry's `audio.m4a` to clip real
  audio instead of the tones. On the simulator on 13 November 2026: `ok: true`, video in about
  0.6 s with 46 progress events, audio in about 10 ms.

### Native modules merged, 13 November 2026

`build/v1-record`, `build/v1-transcribe` and `build/v1-embed-clip` are merged into `build/v1`.
The only conflicts were the three builders' notes above, and all three are kept. After a clean
prebuild the app builds for the simulator with no warnings from `modules/`.

**Module checks.** `src/module-checks.tsx` runs every harness from the dev tools, or straight from
a link such as `xcrun simctl openurl booted "oncesaid://dev?check=record"`. It shows the report
and writes it to `Documents/module-checks/<name>.json` in the app's container
(`xcrun simctl get_app_container booted app.oncesaid data`). The checks are `record`,
`recordLong`, `crash`, `recover`, `transcribe`, `embed`, `clip`, `clipRecording` (clips the
longest harness recording, so the clip module cuts audio the recorder made) and `clear`.
`dev-tools.tsx` shows only this for now. The settings builder keeps it as a section when building
the rest of the dev tools.

What ran on "Oncesaid iPhone 17 Pro" (iOS 26.5), in the app:

- **record:** all 16 steps passed. With `long`, a 67 second recording rolled over into 4 segments
  and joined into one `audio.m4a` (AAC mono 44.1 kHz, 67.0 s) with exactly 3,350 peak bytes. The
  Mac's microphone gave real but quiet audio (about -30 dB at its loudest). A recording killed with
  `simctl terminate` after 42 seconds was found on relaunch and finished at 30.1 seconds from the
  closed segment.
- **clip:** `ok: true` on the test tones and on a real recording. ffprobe: H.264 High, 1080 by
  1920, 30 fps, AAC LC mono, exactly 6.000 s; the audio trim is 6.5 s. The frame at 3 seconds
  shows card 3, as it should. All four failure cases rejected with readable sentences.
- **embed:** `available: false`, "Embedding model requires compilation", as the builder found.
  `info` reports 512 dimensions, but no vector could be made on the simulator.
- **transcribe:** permission granted, then `localeStatus` gave `supported: false` and
  `transcribeFile` rejected with "This phone can't turn speech into text on the device". So the
  simulator can't transcribe inside the app either, and the sample journal will use its stored
  transcripts there. The word logic check (`check-words.sh`) passes on the Mac.

For the next builders:

- **Error text.** Transcribe rejections reach JavaScript wrapped as "Calling the 'transcribeFile'
  function has failed → Caused by: …", like record's. Clip and embed messages arrive clean. Use
  `recordErrorMessage` (or the same stripping) before showing a transcribe error.
- **The speech permission prompt says audio goes to Apple.** `requestPermission` shows the system
  text "Speech data from this app will be sent to Apple to process your requests", which
  contradicts "nothing leaves your phone". On the Mac, SpeechTranscriber worked without that
  authorization. If a real iPhone confirms that too, onboarding should stop asking for it
  **(verify)**.
- `apps/app/expo-env.d.ts`, which `expo start` writes, is now in `.prettierignore`.

Only a real iPhone can confirm: transcription (live and from a file) and the model download,
meaning search, whether SpeechTranscriber needs speech recognition permission, a real call or
Siri interrupting a recording, AirPods route changes, recording with the screen locked, how long a
30 minute join takes, and clip export speed on the phone's encoder.

### Journal layer, 13 November 2026

Built on `build/v1`: the core additions (all of "Core additions" above, with tests), the
database, entry files, ids, settings, the recorder controller, ingest, Ask, kept moments, the
purchase layer and access, Export everything, the sample journal and its fixtures, and the dev
tools around them. No core, paper kit or purchases builder had run, so this step wrote their
non-screen parts too.

**Changes to the contracts.**

- `settings` gains `stubPlus` (the purchase stub's subscription). `clearSettings(keep)` and
  `finishOnboarding()` (sets `onboarded`, and `trialStartedAt` if unset) live in `settings.ts`.
- `PurchaseLayer` gains `kind: "revenuecat" | "stub"` for the dev tools. `buy` resolves, unchanged,
  when the person cancels. `access.ts` also exports `startPurchases()`, `applyPlusStatus()` (call
  it with the result of `buy` or `restore`), `usePlusStatus()` and `currentAccess()`.
- `access()` treats a trial that hasn't started (before onboarding ends) as starting now.
- `exportManifest` takes rows shaped like `ExportEntryRow` and `ExportKeptRow` in
  `packages/core/src/archive.ts`; deleted entries and kept moments of deleted entries are left out.
- `markWords` also marks a word that starts with the term's stem, because FTS5 matches a prefix
  of the porter stem ("running" finds "runner").
- `embedderFor(locale)` (cached `Embedder.info`) is in `ask-index.ts`, and ingest uses it, so the
  two never import each other in a cycle.
- `metro.config.js` adds `bin` to the asset extensions and `eslint.config.js` allows `require` of
  `.m4a`, `.bin` and `.json`, both for the fixtures.

**How the pieces behave.**

- **Ingest** never throws away words: transcribing again keeps the entry's existing words if the
  new attempt finds none. A missing language model (`ERR_NOT_INSTALLED`) leaves the entry in
  `transcribing` with a detail, so the next launch tries again; any other failure saves the entry
  `ready` with no words. Ingests run one at a time through a queue. `retranscribe(id)` and
  `reindex()` are exported.
- **Deleting** an entry deletes its moments (and so search rows and embeddings), clears its words,
  removes its folder and keeps the row as a tombstone. Its kept moments get `deleted_at` too.
- **The recorder** (`src/recorder.ts`) keeps state outside React (`useRecorder()`), returns
  `"paywall"`, `"microphone"`, `"busy"` or `"failed"` from `startRecording()` instead of throwing,
  and handles every finished recording from the `stopped` event. Live transcription starts only
  when `localeStatus` says the model is installed; a supported but missing model starts
  `installLocale` in the background and the entry is transcribed from the file later.
- **Onboarding** is a stand-in with one Start button (`onboarding-done`) that calls
  `finishOnboarding()`, so the guarded routes can be reached. The settings builder replaces it.
- **Export** writes the zip with `fflate` from 256 KB reads and opens the share sheet from
  `src/export.tsx`, a working screen in the paper style that the settings builder can restyle.
- **The sample journal** is eight entries of 7 to 15 seconds (shorter than the 10 to 40 planned).
  Samantha's "Mum" is transcribed as "Mom", so "What did Mum say about the garden?" finds the
  garden entries by "garden" only. The fixtures stay out of production bundles only because the
  dynamic `import()` sits inside `if (__DEV__)`; an early `return` before it was not enough, and
  `npx expo export --platform ios` then shipped all 16 fixture files.

**Dev tools links.** Each writes `Documents/module-checks/<name>.json`: `oncesaid://dev?run=sample`,
`run=clear`, `run=entries`, `run=ask&q=...`, `run=reindex`, `run=delete&id=`, `run=keep&id=`,
`run=export&keep=1`, `run=buy&state=year`, `run=unbuy`, `run=trial&state=15`,
`run=access&state=expired` and `run=record&state=4`. A link can reach the screen twice, so the
same link is ignored for 10 seconds.

What ran on "Oncesaid iPhone 17 Pro" (iOS 26.5):

- Sample journal: 8 entries, 98.9 s of audio, every entry `ready` with `transcriber: "fixture"`
  (the simulator rejects `transcribeFile`), 8 moments and search rows, no embeddings
  (`available: false`).
- Ask, keyword only: "tomatoes", "east wall", "lake", "pancakes", "herons", "Lisbon", "coffee" and
  "birthday restaurant" each return the right entry first with the words marked; "running in the
  rain" returns the run entry, then the beans entry by "runner". "what did I say" and "zebra"
  return nothing.
- Resume: an entry set back to `indexing` with its moments deleted, and one set to `transcribing`,
  were both `ready` again after relaunch, with their words kept and search working.
- Keep and delete: a kept moment was stored; a deleted entry became a tombstone, its folder and
  moments were removed and it no longer matched "coffee".
- Export: a 734 KB zip that `unzip -t` accepts, with the readme, `journal.json` (7 entries after
  the delete, 1 kept moment) and audio byte-identical to the entry files. The export screen showed
  progress and the share sheet.
- Access: trial at 13 days, expired at 15, Plus after a stub purchase even at 15 days, expired
  again after `unbuy`, and each dev override.
- Recording through `startRecording()` for 5 seconds: 244 peaks, a 5.0 s entry, saved `ready` with
  no words, since the simulator can't transcribe.

Not checked: RevenueCat with a real key, live words in `recorder.ts` (needs a phone), meaning
search, and the 30 minute cap through `recorder.ts`.

### Paper kit and Record, 13 November 2026

Built on `build/v1`: the paper kit and the Record screen. Every route in the table above already
existed; Days, Ask, Moment, Share, Kept, Settings and Paywall still render `src/placeholder.tsx`,
which now draws the grid page, the header and a back button (on stack screens), so each builder
only replaces their own screen file.

**The kit**, all in `apps/app/src/`:

- `paper.ts` adds `GRID_ORIGIN` (lines at x = 19 and y = 9 plus every 20 pt, from the screen's
  top left, as the design's `background-position` puts them), `PAGE` (22 pt sides, 10 pt under
  the status bar) and `TYPE` (kicker, title, live, said, hint, label, body, timer).
- `grid-lines.tsx` (new, not in the ownership table): `GridLines({ top, left, square })`, an SVG
  pattern placed so its lines meet the page's grid wherever the view sits. It's separate from
  `sheet.tsx` so the tab bar can use it without an import cycle. The share card can use it with
  `square={16}`.
- `sheet.tsx`: `Sheet({ scroll, tabs })`, the page with the fixed grid, the safe area and the
  design's margins. Content scrolls over the grid. `tabs` keeps the last line clear of the tab
  bar.
- `tab-bar.tsx`: `TabBar` (passed to `Tabs` as `tabBar`) and `useTabBarSpace()`. The bar is
  absolutely positioned, so every tab screen runs under it; a 22 pt SVG mask fades the content
  out while the grid carries on over the fade. Test ids `tab-record`, `tab-days`, `tab-ask`.
- `icons.tsx`: `Icon({ name, size, color })` with the design's tab icons plus play, pause, mic,
  full, keep, kept, share, back, close and settings.
- `icon-button.tsx`: `IconButton`, round, outlined or `filled` (play is `filled`).
- `ink-button.tsx`: `InkButton`, `solid` (Send clip) or `ghost` (Full, Keep).
- `pen-line.tsx`: `PenLine({ peaks, height, width?, played, points })`. Without `width` it fills
  its parent. It draws the whole line faint and the played part red on top, both through core's
  `penLine`, so the two always share one geometry.
- `squares.tsx`: `Squares({ cells, columns, onPress })` for `recentDays` cells.
- `said-text.tsx`: `SaidText({ words, marks })` for matched words, or `current` for karaoke
  (said ink, current word in the wash, the rest faint). The wash is a background plus a red
  underline; React Native can't draw the design's inset shadow.
- `page-header.tsx` (new): `PageHeader({ kicker, title, actions, leading })`.

**Fonts.** Kalam and Schibsted Grotesk were already embedded at build time by the `expo-font`
config plugin, so they're there before the first screen without a runtime load. The PostScript
names in `FONT` match the files. Kalam needs a line height of about 1.4 times its size or iOS clips
the tops of capitals, so `TYPE.title` uses 42 with negative margins to keep the design's spacing.

**Record** (`src/record.tsx`) follows the design: the date kicker (in the phone's own date order,
so en-CA reads "Friday, November 13"), the title, the red timer with its dot, live words (said in
ink, forming faint, scrolled to the newest line), the live pen line, the 92 pt button with the
dashed red ring turning every 14 seconds while recording, and the hint. The live line puts
0.16 s of peaks in each point, fills from the left to 46 of 56 points and then scrolls; the paper
ahead of it is a flat faint line, since there's no audio there yet. Other states: the 25 minute
note, the 30 minute message, "Saved. You'll find it in Days.", Saving, an interruption with
Continue and Finish (Finish only for `storage`), the microphone error with Open Settings, and the
trial-ended state (the timer hidden, a note that recording needs Plus and that every recording
stays playable, shareable and exportable, a faint dot, and "See Oncesaid Plus"; the button opens
the paywall too). The tab bar shows on Record, though the design's Record phone has none, because
Record is a tab.

**Previews.** In development builds `oncesaid:///?preview=<name>` shows a fixed Record state from
`src/record-preview.ts` (new): `idle`, `recording`, `notice`, `call`, `storage`, `saving`, `saved`,
`limit`, `microphone` and `expired`. The simulator can't transcribe or be interrupted, so this is
how those states are seen there. Buttons do nothing in a preview.

What ran on "Oncesaid iPhone 17 Pro" (iOS 26.5): screenshots of every preview compared with the
design's Record phone (rendered from `directions.html` with headless Chrome); a real 10 second
recording through Maestro (`record-button`, then the saved message); Record, Days, Ask, Kept and
back through the tab and placeholder test ids; and, with `run=access&state=expired`, the record
button opening the paywall. On a phone: live words, haptics and the real interruption and cap
events.

### Days, 13 November 2026

Built on `build/v1-days`: the Days screen (`src/days.tsx`), with two new files beside it.

- `entry-dates.ts` (new): how an entry's time and length read on Days, in the phone's own date
  order ("Tue Nov 10 · 9:40 pm" on en-US), "12 sec" under a minute and whole minutes after, and
  the kicker ("8 entries since September", with the year when it isn't this year, and "A new
  journal" when there are none). It's pure but uses `Intl` with the phone's locale, so it stays in
  the app; it could move to core with tests at a merge.
- `entry-peaks.ts` (new): `usePeaks(path)` and `loadPeaks(path)`, the same file and API the ask
  builder wrote on `build/v1-ask-moment`, so the two merge as one. This copy narrows `loaded`
  explicitly, because `loaded?.path === path ? loaded.peaks` fails `tsc` here.
- Days is a `FlatList` over `GridLines` instead of `<Sheet tabs scroll>`, so a year of entries
  stays virtualised. It uses the kit's `useTabBarSpace()` for the fade clearance, and starts below
  the status bar so entries don't scroll under the clock. `Sheet`'s scroll mode does let content
  run under the status bar; that's worth fixing in the kit.
- The squares show 70 days at 14 a row; tapped, 378 days at 21 a row (about a year), and tapped
  again, back. Today is red; a day's square gets darker with each live entry, up to full ink at four.
- Rows: date and time left, length right, the first line in Kalam (soft for "Recording now.",
  "Writing out the words." and "No words were picked up in this one."), and the pen line from
  `peaks.bin` at 60 points and 18 pt. A row is disabled while it's recording. Tapping opens
  `/entry/[id]` with only `id`; touch and hold asks before deleting.
- The header has Kept (`days-kept`) and Settings (`days-settings`). The empty state is a short
  note and "Record your first entry" (`days-record-first`), which opens the Record tab.
- Test ids: `days-screen`, `days-squares`, `days-entry-<n>`, `days-empty`.

The entry detail at `/entry/[id]` is `src/moment.tsx`, which the ask builder is writing on
`build/v1-ask-moment` with a shared player (`src/player.ts`). Days doesn't build a second one. Moment
needs to handle being opened from Days with only `id`: show the entry from the start, title or
first line, and play the whole entry.

What ran on the "Oncesaid days" simulator (iPhone 17 Pro, iOS 26.5, Metro on 8165): the empty
state on a cleared journal; the sample journal with 8 entries, compared with the design's Days
phone; the year view and back; scrolling under the tab bar's fade; an entry opening
`/entry/[id]`; Kept opening; delete through the confirm (the kicker went to 7). Expo's floating
dev menu button sits over the Settings button on the simulator, so that tap opened the dev menu
instead; the button is wired the same way as Kept.

### Ask and Moment, 13 November 2026

Built on `build/v1-ask-moment`: the Ask screen (`src/ask.tsx`) and the Moment screen
(`src/moment.tsx`), with four new files that aren't in the ownership table, plus two additions to
core.

- `player.ts` (owned by "record and days" in the table, written here because Moment needs it): one
  `expo-audio` player for the whole app, with state outside React (`usePlayback()`). `play({
entryId, audioPath, from, until, key })` seeks and plays, pausing itself at `until`; `resume`,
  `pause` and `seek` (which loads the entry without playing). `key` says who started it (a
  result's moment id, `"moment"` or `"full"`), so a card knows it's the one playing, and a moment
  played on Ask carries on when its Moment screen opens. `play` refuses while the recorder isn't
  idle, since the recorder owns the audio session. The Days builder should use this file rather
  than write another.
- `entry-peaks.ts`: `usePeaks(peaksPath)` reads `peaks.bin` once and keeps the 32 most recent
  entries. Days can use it for its pen lines.
- `ask-result.tsx`: the result card. The play button is absolutely positioned top-right; the
  quote's first line is found by laying the quote out once at the narrower width
  (`onTextLayout`), then drawn as two `SaidText` runs, so the text wraps round the button the way
  the design's float does.
- `search-streak.tsx`: the red streaks, one across grid row 12 and one down grid column 12. Ask
  measures where its content sits with `measureInWindow` when a search starts, so the streaks land
  on the page's lines. They run for at least 1.6 s. An `Animated.delay` inside a native-driven
  looped sequence never ran on the simulator, so each streak loops a plain `timing`. The streak
  line is drawn as 14 Views of rising opacity rather than an SVG gradient.
- Core: `passageAt(count, current, anchor)` and `clock(seconds)` in `playback.ts`, with tests.

**Behaviour.**

- Ask searches on the keyboard's Search key, not as you type, and searches again quietly when the
  journal changes. Without Plus the box opens the paywall and a note says every entry is still in
  Days to play, share and export. The mic icon is drawn as in the design but doesn't dictate; tapping
  the box focuses the field, and the keyboard's own dictation works.
- A card's play button plays from `playFrom` to the moment's end and turns into pause. Tapping the
  card opens `/entry/[id]` with `start`, `first` and `last`.
- Moment shows the found moment (widened back to the word where playback starts) and turns pages
  of the same size as playback moves on, so Full and scrubbing keep the words in view. Before
  anything plays the passage is all ink; once this entry is playing it's said, now and to-come.
  Play plays the moment and stops 0.5 s after its last word; Full plays the whole entry; the pen
  line covers the whole entry and can be tapped or dragged. Keep keeps the passage on screen and
  turns into Kept (tap again to stop keeping it). Share sends `entry`, `first` and `last` of that
  passage to `/share`. Leaving Moment pauses its entry.

**Differences from the design kept on purpose.** Moment has a back button and the share button in
a row above the kicker, since it's a stack screen. Card dates follow the phone's date order
("Wed, Sep 2"). Only the first card says "into the entry", as drawn. Quotes come from
`quoteWindow`, so a quote can start mid-sentence ("the old house the whole time. Her garden...").

What ran on a simulator named "Oncesaid ask-moment" (iPhone 17 Pro, iOS 26.5) with Metro on 8166
and the sample journal, through Maestro: "garden" and "tomatoes" return the right entries with the
words marked; a card plays in place; opening it continues the same playback on Moment with words
lighting up; play and pause; Keep to Kept; tapping the pen line seeks (0:09 of 0:14) and lights the
words up to there; Full restarts from 0:00; with `run=access&state=expired`, Ask shows the note
and the box opens the paywall. Fast refresh didn't pick up edits in this session, so each check
relaunched the app. Not checked: meaning search (the simulator can't embed), playback with a real
call interrupting, and audio from a 30 minute entry.

For the merge: if a recording starts while something plays, the recorder takes the session and
the player isn't told; Record could call `pause()` from `player.ts` before starting.

### Share, Kept, Settings, onboarding and paywall, 13 November 2026

Built on `build/v1-share-paywall`: `share.tsx`, `share-card.tsx`, `share-clip.ts`, `kept.tsx`,
`settings.tsx`, `onboarding.tsx`, `paywall.tsx`, and `export.tsx` restyled with the paper kit. The
UI kit, routes and `root.tsx` are unchanged.

**New files** (not in the ownership table):

- `card-capture.ts`: captures a view as a PNG through react-native-view-shot's native module.
  The package's `react-native` export condition points at its TypeScript source, which fails this
  repo's strict type check (`verbatimModuleSyntax`, `exactOptionalPropertyTypes`), so importing
  `react-native-view-shot` breaks `pnpm check`. A pnpm patch that drops that condition would let
  the merge step use `captureRef` directly.
- `entry-peaks.ts`: `readPeaks` and `useEntryPeaks`, an entry's `peaks.bin` as 0..1 values,
  cached. Days and Moment may want the same; one copy should stay at merge.
- `when.ts`: the date and length formats these screens print.
- `legal-links.ts`: Terms of Use (Apple's standard licence agreement until Oncesaid has its own),
  the privacy page at `https://oncesaid.app/privacy` (**not published yet**; the site has no
  privacy page) and Apple's subscriptions page.
- `language-name.ts`: Hermes has no `Intl.DisplayNames`, so common languages are listed.
- `modal-lift.ts`: inside a page-sheet modal `Sheet` still pads by the screen's top safe area,
  which leaves about 60 pt of empty sheet. Share, Paywall and Export pull their first row up. A
  `modal` prop on `Sheet` would be the cleaner fix in the kit.

**Share.** The still card draws the whole pen line red (the design shows it part played). Send clip
renders one card per word (words under 0.18 s apart share a card), each a 360 by 640 pt frame drawn
off the side of the screen and captured at 1080 by 1920, then calls `Clipper.exportVideo`; Send
audio only uses `trimAudio`. Cards and clips are deleted after the share sheet closes. The quote
starts with a capital and drops a trailing comma. Test ids: `share-send`, `share-send-audio`,
`share-close`, `share-missing`.

**Kept.** Cards like Ask's results, with the play button top-right and the quote wrapping around
it: the first line is measured with `onTextLayout` and laid out narrower, the rest runs full width.
Tapping a card or its play button opens `/entry/[id]` with `start`, `first` and `last`; long-press
removes it after a confirm. Test ids `kept-<n>`, `kept-<n>-play`, `kept-back`, `kept-empty`.

**Paywall.** Yearly first and selected, the price on the Subscribe button, the placeholder note
when `placeholder` is true, the renewal and cancellation terms, Restore purchases, Terms of Use
and Privacy Policy. The close button always shows. Because the trial is the app's own,
subscribing during it starts billing straight away, and the terms say so.

**Onboarding.** Three pages: what Oncesaid does, where the journal lives, then microphone and
speech recognition. Once speech is allowed it checks the locale and downloads the model with
progress; Start doesn't wait for the download. Test ids `onboarding-next`, `onboarding-back`,
`onboarding-microphone`, `onboarding-speech`, `onboarding-done`.

**Settings.** Plus status (trial days left, renewal, or expired), Manage subscription when
active, Restore purchases, Export everything, the transcription language (read only; choosing one
needs a supported-locales call the transcribe contract doesn't have yet), privacy, terms, version
and, in development builds, the dev tools.

For the merge step:

- `NSMicrophoneUsageDescription` in `app.config.ts` says recordings stay on the phone "unless you
  turn on backup", but v1 has no backup. Suggested: "Oncesaid records your journal entries. The
  recordings stay on your phone."
- The `oncesaid://dev?run=keep&id=` link was ignored the second time within a few seconds for a
  different entry id; the dev tools' link de-duplication may key on `run` alone.

What ran on "Oncesaid share-paywall" (iPhone 17 Pro, iOS 26.5), Metro on 8167, with the sample
journal: onboarding from a fresh install (the simulator reports transcription unsupported, which
onboarding shows); Share for "the tomatoes go against the east wall", where Send clip made a
4.08 s H.264 1080 by 1920 video whose frames light the words in order, and audio only opened the
share sheet, both clips gone from `Caches/clips` afterwards; Kept with two moments, opening one
and removing one; Settings in trial and Plus; the paywall in trial, expired (dev override) and
Plus after a stub purchase at 15 days; Export to the share sheet. Not checked: RevenueCat with a
real key, the speech permission and model download on a phone, and the links in a browser.

### Merge, 13 November 2026

The Days, Ask and Moment, and Share and Paywall branches are merged into `build/v1`.

- `entry-peaks.ts` is the Days and Moment copy (`usePeaks`, `loadPeaks`). Share and Kept use it
  too. `when.ts` is folded into `entry-dates.ts`, and clip lengths use core's `clock()`.
- `Sheet` has a `modal` prop for page-sheet modals (Share, Export, Paywall), which replaces
  `modal-lift.ts`. A scrolling `Sheet` now stops at the status bar instead of passing under the
  clock.
- Record pauses the shared player before it starts recording.
- The dev link de-duplication keys on every parameter, so `run=keep` with a new `id` runs.
- `NSMicrophoneUsageDescription` no longer mentions backup.
- The Moment scrubber passes its measured width to `PenLine`. Without it the pen line didn't draw.
- `placeholder.tsx` is gone, since every route has its screen.

Walked by hand on "Oncesaid iPhone 17 Pro" with the sample journal: onboarding from a fresh
install, a real recording, Days (year view, scrolling), Ask, Moment from Ask and from Days, Full,
Keep, Share (a 12.7 s 1080x1920 H.264 clip with AAC, cleaned up after the sheet closed), Kept,
Settings, Export (zip of 9 entries plus `journal.json`), and the paywall in trial, active (stub
purchase) and expired. With the trial expired, recording and Ask open the paywall, and entries
still play, share and export.

Open the dev client with `&__expo_disable_fab=1` in its URL so Expo's floating button doesn't sit
over the top-right buttons.

QA round 1. The end-to-end checks are Maestro flows in `apps/app/flows/`, run in order with
`pnpm --filter app flows` against Metro on 8163 and the "Oncesaid iPhone 17 Pro" simulator. They
start from a fresh install, so the trial and the purchase stub begin clean, and `02-sample-journal`
resets the journal, so later flows expect its 136 entries plus the one `03-record` makes. Screenshots
land flat in `.scratchpad/qa/latest/` (ignored by git). In Maestro, `text:` matches the whole text or
accessibility label as a regex; `label:` only names a step. Toggle buttons are tapped with
`retryTapIfNoChange: false`, because a retried tap undoes the first one. The dev `run=clear` action
now keeps onboarding, the trial start and the locale. Pen lines draw with core `lineHeights`
(averaged, scaled to the line's loudest stretch, squared), because the loudest-per-stretch peaks
drew a flat sawtooth. Quotes start at the sentence their match is in when it is close.

Review round 1 fixes. Transactions use `writeTransaction` in `database.ts`, which opens its own
connection with foreign keys and a 5 second busy timeout, since `withExclusiveTransactionAsync`
opened one with foreign keys off (cascades never fired) and no timeout (writes on the shared
connection failed with "database is locked"). Migration 2 removes words, kept text, moments and
embeddings left behind by deleted entries. `updateEntry` never writes to a tombstone, and ingest
stops at the next step once its entry is deleted. The recorder emits `stopFailed` when a join fails,
including after the cap, and its message says what happens next. `finishUnfinished` rejects with
code `ERR_EMPTY` only when nothing could be read; startup marks only those entries failed and
leaves the rest to the next launch. Startup reads the unfinished entries before the first screen,
so a recording started during recovery is never marked failed. `playFrom` starts at the next word
after a pause instead of snapping back across it. Text carries `maxFontSizeMultiplier` from
`SCALE` in `paper.ts`; the share card doesn't scale. Metro must run without `CI=1` while flows
run, because CI mode turns off file watching and the app keeps the old bundle.

### Finish, 14 November 2026

The last step of the v1 build. `pnpm check` (81 core tests) and all 11 Maestro flows pass on
"Oncesaid iPhone 17 Pro" against a fresh Debug build. A Release build for `generic/platform=iOS`
fails signing without a development team, and builds with `CODE_SIGNING_ALLOWED=NO`, so it
compiles; its bundle has no fixture audio. The checks that need a real iPhone (locked screen,
calls, Siri, AirPods, force quit, low storage, a 30 minute entry, live words in noise, search on
a week of real entries, Messages, Files, the paywall states and VoiceOver) are in
`.docs/iphone-checklist.md`, with how to install a Personal Team build. `architecture.md` now has
the folder map, modules, data model and what is built. The record contract above now describes
the PCM `.caf` segments and the single AAC encode on join.

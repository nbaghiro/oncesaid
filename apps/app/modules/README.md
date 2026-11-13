# Local native modules

Swift, iOS only, written with the Expo Modules API. Each folder's TypeScript entry
(`record/record.ts` and so on) declares the module's contract, and `.docs/plan-v1.md` explains
how each one works.

- `record`: one microphone stream feeding the audio file (in crash-safe 30 second segments), the
  loudness peaks for the pen line and, through `LiveAudioTap`, the live transcriber.
- `transcribe`: speech to text with word timings on the phone, using SpeechAnalyzer and
  SpeechTranscriber, live or from a file. Its pod depends on `record`'s.
- `embed`: sentence vectors on the phone with `NLContextualEmbedding`, for search by meaning.
- `clip`: a moment as a captioned share video, or as trimmed audio.

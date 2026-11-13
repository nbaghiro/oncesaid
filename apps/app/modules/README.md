# Local native modules

Planned, in the order they'll be built (see `.docs/recording-and-storage.md`):

- `record`: one microphone stream feeding the audio file (in crash-safe segments), the loudness
  peaks for the waveform and the live transcriber.
- `transcribe`: speech to text with word timings, on the phone. Apple's SpeechAnalyzer on iOS 26
  and later, Whisper elsewhere.
- `embed`: text embeddings on the phone, for search by meaning.

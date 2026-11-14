# Voice line research

Every screen draws the voice as a pen line: Days rows, Ask cards, the playing moment, the share
card, Kept, Record and onboarding. Until November 2026 the line looked like an even zigzag, the
same height all the way along, so it read as decoration. This note records how well-known products
draw speech, why their waveforms read as a voice, and what Oncesaid changed. The comparison page
is `.scratchpad/voice-lines.html`.

## Why the line looked uniform

The sample journal was never the cause. Its peaks come from real `say` audio, metered the same
way the recorder meters. Only two places used made-up values: the onboarding sample and the Record
preview in development builds.

The problem was the drawing:

- The recorder stores the loudest sample in each 20 ms on a dB scale from -50 dBFS to 0 dBFS. On
  that scale ordinary speech sits between -15 and -3 dB, which is 0.7 to 0.95 of the range, and
  the quiet ends of syllables are still above 0.5. About 60 percent of the sample journal's peaks
  are in the top fifth of the range.
- The line averaged those dB values over 56 to 60 points, so each point covered a quarter of a
  second or more, and short pauses between words were averaged away.
- Every point alternated above and below the centre at a fixed spacing, so with similar heights
  the result was a regular sawtooth.

Storage is fine as it is. The byte scale is a lossless enough record of the level (about 0.2 dB a
step) and converts back to amplitude exactly, so the recorder and existing entries didn't change.

## What other products do

Sources were read directly where linked. Apple Voice Memos, iMessage, WhatsApp's renderer,
Descript, Riverside and Otter don't document how they draw waveforms, so what's said about them
comes from how they look.

**Telegram** is the best documented. The Android encoder
([audio.c](https://raw.githubusercontent.com/DrKLO/Telegram/master/TMessagesProj/jni/audio.c))
takes the loudest sample in each of 100 buckets, linear, and scales against 1.8 times the mean of
the buckets rather than the clip's maximum, so one loud sound can't flatten the rest. The desktop
encoder
([media_audio_capture.cpp](https://raw.githubusercontent.com/telegramdesktop/tdesktop/dev/Telegram/SourceFiles/media/audio/media_audio_capture.cpp))
does the same. The values are sent as 5 bits each
([documentAttributeAudio](https://core.telegram.org/constructor/documentAttributeAudio)). The iOS
renderer
([AudioWaveformNode.swift](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/TelegramUI/Components/AudioWaveformNode/Sources/AudioWaveformNode.swift))
draws 2 pt bars with 1 pt gaps, re-buckets to `width / 3` bars and draws anything under 2 pt as a
dot, which is how silence shows. The desktop style
([chat.style](https://github.com/telegramdesktop/tdesktop/blob/dev/Telegram/SourceFiles/ui/chat/chat.style))
uses 2 px bars, 1 px gaps and heights from 3 to 17 px, split into played and unplayed colours.

**wavesurfer.js** ([renderer-utils.ts](https://github.com/katspaugh/wavesurfer.js/blob/main/src/renderer-utils.ts))
takes the largest absolute sample per bar, one bucket per bar (`barWidth + barGap`), linear, and
`normalize` scales to the clip's own maximum. Its line mode is still a filled envelope.

**BBC audiowaveform and peaks.js** ([DataFormat.md](https://github.com/bbc/audiowaveform/blob/master/doc/DataFormat.md),
[README](https://github.com/bbc/audiowaveform)) store a minimum and maximum per block of samples
per pixel, linear, 8 or 16 bit, and re-bucket by taking the minimum of minimums and the maximum of
maximums ([waveform-data.js](https://github.com/bbc/waveform-data.js/blob/master/src/waveform-data.js)).

**Audacity** ([manual](https://manual.audacityteam.org/man/audacity_waveform.html)) draws the
per-pixel peak in dark blue with the RMS of the same samples in light blue. The linear view is the
default; the dB view fills the display more evenly, with a lower limit set in preferences.

**SoundCloud** ([blog](https://developers.soundcloud.com/blog/waveforms-let-s-talk-about-them))
stored 1,800 values a track, from 0 to 1, and drew them on a canvas; on iOS the shape is drawn once
and used as a mask for the played and unplayed colours
([iOS blog](https://developers.soundcloud.com/blog/ios-waveform-rendering)).

**DSWaveformImage**, a widely used iOS library
([WaveformAnalyzer.swift](https://github.com/dmrschmidt/DSWaveformImage/blob/main/Sources/DSWaveformImage/WaveformAnalyzer.swift)),
works in dB with a -50 dB floor and averages with `vDSP_desamp`, then draws a mirrored filled
envelope by default. Apple's [vDSP](https://developer.apple.com/documentation/accelerate/vdsp)
offers the conversion and downsampling it uses.

**Voice Memos, iMessage and WhatsApp** (from their appearance) draw thin round-capped bars,
mirrored about a centre line, with pauses as short stubs or dots. WhatsApp's message carries a
waveform as raw bytes, 64 values in third-party senders, with no published format.

## What makes a waveform read as speech

- **Contrast between neighbours.** A word rises and falls over 100 to 300 ms, and a reader
  recognises speech from that rhythm. Linear amplitude keeps the dips between syllables deep. A dB
  scale with a low floor lifts them close to the peaks, which is why it looks like a block.
- **Real pauses.** Silence has to draw as nothing, or as a dot, not as a short spike. That needs a
  gate just above the room's own noise.
- **A robust scale.** Scaling to the clip's single loudest moment lets one cough flatten an entry.
  Telegram's 1.8 times the mean avoids that.
- **One bucket per mark, set by the width.** Products take as many buckets as they draw marks,
  about one every 2 to 3 points, rather than a fixed count.
- **No smoothing across marks.** The variation between neighbours is the signal.
- **Shape.** Bars and filled envelopes are the common forms. No shipped product we found draws
  recorded speech as a single continuous pen line, so the line has to carry the same information
  as the bars: its turns follow the envelope and it runs flat through pauses.

## What Oncesaid does now

The comparison page draws six options at the app's sizes from `say` audio, metered exactly as the
recorder meters, with and without added room noise. The chosen one is option A, the pen line on
the real envelope, because it keeps the design's single pen stroke and shows words, syllables and
pauses. Bars read clearly but give Oncesaid the face of every other voice app, and the filled
envelope turns into a blob at 14 points.

`lineHeights` in `packages/core/src/peaks.ts`:

1. turns each stored peak back into linear amplitude;
2. averages the peaks in each stretch, one stretch per turn of the line;
3. sets a gate at 2.5 times the quietest tenth of the non-silent peaks (8 dB over the room's
   floor), never below -44 dBFS and never above 26 dB under the loud end of the clip, and draws
   anything under it flat;
4. scales the rest to 1.8 times the average voiced stretch, capped at the loudest, with a minimum
   of 0.1 so a soft word still shows.

`PenLine` makes one turn every 2.5 points, worked out from its width, so a 356 point Days row has
143 turns where it had 60. The played part is drawn in red over the same turns.

Limits: the comparison uses synthetic speech, which is more even than a person talking, and a
simulated room. The thresholds should be checked against recordings made on an iPhone in a few
rooms, which is on the iPhone checklist. A Days row for a long entry still compresses minutes into
143 turns, so it shows the overall rhythm and longer pauses rather than single words.

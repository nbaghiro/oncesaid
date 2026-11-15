# iPhone checklist

The checks only a real iPhone can do. The simulator has no voice to record and no calls, Siri,
AirPods or locked screen, so the Maestro flows in `apps/app/flows/` cover everything the sample
journal can reach and this list covers the rest. Run it before the first TestFlight build and again
after any change to the `record`, `transcribe` or `clip` modules.

Each check has steps and what should happen. Write the result and the date next to each one
(pass, or what went wrong), and turn anything that fails into a fix before release.

## Install a build on the phone

Oncesaid needs no backend, push or associated domains, so a free Personal Team signs it, as with
LingerCam's first device builds. A Personal Team build expires after 7 days and has to be
installed again; a paid GalleoApp, Inc. team doesn't have that limit.

1. **Xcode:** Settings → Accounts → add your Apple ID. It gets a Personal Team.
2. **The iPhone:** iOS 26 or later, unlocked, plugged into this Mac by cable for the first
   install, and set to trust this Mac. Turn on Developer Mode: Settings → Privacy & Security →
   Developer Mode, then restart the phone and confirm. (The option appears once Xcode has seen
   the phone; if it's missing, open Xcode → Window → Devices and Simulators with the phone
   plugged in.)
3. **The team id:** the Personal Team's id is on the phone's provisioning profile in Xcode, or in
   Xcode → Settings → Accounts → the team. Put it in `apps/app/.env.local` as
   `APPLE_TEAM_ID=XXXXXXXXXX`, which `app.config.ts` reads. If `app.oncesaid` is already taken
   by another team, change the bundle id locally for this build only and don't commit it.
4. **Build and install the development build:**

    ```
    cd ~/Documents/code/oncesaid/apps/app
    xcrun xctrace list devices                # the phone's exact name
    npx expo run:ios --device "<phone name>" --port 8163
    ```

    The first build takes 5 to 10 minutes and opens the app on the phone. If the phone asks,
    trust the developer in Settings → General → VPN & Device Management, and allow Local Network
    when the development launcher asks, since it loads JavaScript from Metro on this Mac.

5. **Every later session:** start Metro with `pnpm --filter app start` on the same Wi-Fi as the
   phone, open Oncesaid and tap the Mac's address in the launcher.

The development build has the dev tools (Settings → Development tools), which set the Plus state
and the trial start, and clear the journal. To fill the journal, restore the test account in
`.docs/test-accounts.md` from Days ("Restore from a backup"); on a phone, `EXPO_PUBLIC_API_URL` and
`S3_PUBLIC_ENDPOINT` must use the Mac's LAN address. Check the recording items with a fresh
journal, so real entries aren't mixed with the restored ones; use Clear journal first.

For the checks that care about real-world speed and memory (the 30 minute entry, a week of
entries), also install a Release build, which runs without Metro:
`npx expo run:ios --device "<phone name>" --configuration Release`. A Release build without
`EXPO_PUBLIC_REVENUECAT_IOS_KEY` offers nothing to buy, so the paywall checks use the development
build.

## Recording

### Screen locked for 10 minutes

1. Start an entry and talk for about 30 seconds.
2. Press the side button to lock the phone. Keep talking, on and off, for 10 minutes.
3. Unlock, open Oncesaid, talk for another 30 seconds and tap to finish.

Should: the timer reads about 11 minutes when you unlock and carries on. The entry's length in
Days matches the timer. Playing the entry has your voice the whole way through, with no gap at
the lock or unlock. The words from the locked stretch are in the transcript and Ask finds them.

### A phone call mid-entry

1. Start an entry and talk for a minute.
2. Call the phone from another phone (or FaceTime audio). Answer, talk for 30 seconds, hang up.
3. Back in Oncesaid, tap Continue, talk for 30 seconds and finish.
4. Repeat, declining the call instead of answering. Then repeat once more and tap Finish instead
   of Continue.

Should: the recording pauses when the call rings and Record says "Recording paused for a call."
with Continue and Finish. Nothing from the call is in the entry. Continue carries on in the same
entry, so Days shows one entry with one continuous timeline and both stretches of your voice.
Finish saves what was recorded before the call.

### Siri

1. Start an entry and talk for 30 seconds.
2. Hold the side button (or say "Siri") and ask the time. Let Siri finish.
3. Return to Oncesaid, tap Continue, talk and finish.

Should: the recording pauses and says "Recording paused because another app needed the
microphone." iOS doesn't say which app took the microphone, so Siri is reported as another app.
Nothing Siri heard or said is in the entry, and Continue carries on in the same entry.

### AirPods in and out

1. With AirPods connected, start an entry and talk for 30 seconds.
2. Take both AirPods out (or put them in their case). Keep talking for 30 seconds.
3. Put them back in. Talk for 30 seconds and finish.
4. Repeat, starting with no AirPods and connecting them mid-entry.

Should: the entry keeps recording through each change without pausing, with at most a short gap
where the input switched. The second stretch is recorded from the iPhone's microphone. The entry
plays back with all three stretches and the live words keep coming after each switch.

### Force-quitting mid-entry, then reopening

1. Start an entry and talk for 2 minutes.
2. Swipe up to the app switcher and swipe Oncesaid away.
3. Open Oncesaid again and go to Days.

Should: the entry is in Days with nearly everything you said (a second or so at the very end
may be missing), and it plays. It shows as being transcribed and then gets its words and becomes
searchable, without anything to tap. Also check that a recording started straight after
reopening, while the recovered entry is still being transcribed, works and stays separate.

### Low storage

1. Fill the phone until less than 250 MB is free (large video or a big download), and tap record.
2. Free up a little more than 250 MB, start an entry and keep recording while space runs out.
3. With low space, try Send clip and Export everything on an existing entry.

Should: with less than 250 MB free, recording doesn't start and says "Your iPhone is nearly out of
space. Free some up and try again." If space runs out during an entry, Record says "Recording
stopped because your phone is full. Finish to save what's recorded." and Finish keeps what was
recorded. A clip without room says "There isn't enough free space on this iPhone to make the
clip. Free up some space and try again." and an export says "The export stopped. Check there's
free space on your iPhone and try again." No entry already in the journal is lost.

### A 30 minute entry

1. Start an entry and leave it running with speech in the room (a podcast playing nearby works).
   Lock the phone for part of it.
2. Watch Record at 25 minutes and again at 30.

Should: at 25 minutes a note under the timer says "Five minutes left in this entry. It stops and
saves at 30 minutes." At 30 minutes the recording stops by itself and says "That's 30 minutes, so
this entry is saved. Tap to start another." The entry is 30:00 long in Days, plays the whole way
through, scrubs smoothly in Moment, and its words are searchable. Note how long transcription and
indexing took after it stopped, and whether the phone got warm.

### Live words in a noisy room

1. Record a 2 minute entry in a café, with a TV on, or with music playing, reading a paragraph you
   have written down.
2. Compare the saved transcript with the paragraph.

Should: words appear on Record as you speak, said words in ink and forming words in faint grey.
The saved transcript is close enough to the paragraph that Ask finds its key nouns. Write down
roughly how many words were wrong, so later changes can be compared against it. This is a
measurement of Apple's on-device model in that room, not a pass or fail on its own.

### The pen line on real voices

1. Record three short entries: one in a quiet room, one with a fan or the TV on low, and one
   spoken softly with long pauses.
2. Look at each in Days, in an Ask result and while it plays in Moment.

Should: words show as clusters of turns, the dips between syllables are visible, and pauses draw
as a straight line along the centre. In the noisy room the pauses may ripple slightly but stay
well below the words. A soft entry still fills most of the line's height. If pauses don't go flat
or soft speech disappears, note the room and keep the entry's audio from Export everything, so its
peaks can be made with `afconvert` and `apps/app/fixtures/make-peaks.mjs` and the gate in `lineHeights` tuned
against them.

## Search, sharing and export

### Search on a week of real entries

1. Record at least one entry a day for a week, on different topics (2 to 10 minutes each).
2. In Ask, search for a word you know you said, a name, and a topic phrased differently from how
   you said it ("money worries" when you talked about rent).

Should: results come back within a second or two, quotes have the matched words marked in red,
and play starts about 3 seconds before the match in your own voice. The exact word and the name
are in the top results. Note whether the reworded topic search found the right entry: meaning
search uses Apple's contextual embedding, which was only compared on a small sample on macOS.

### Sharing a clip to Messages

1. Open a moment from Ask, tap Share, then Send clip, and send it to yourself in Messages.
2. Play it in Messages on the phone, and on another device if you have one.
3. Repeat with Send audio only.

Should: the clip is up to 30 seconds, plays in Messages with sound, and the captions follow the
words. The audio-only file plays too. Only the clip is sent: nothing else from the journal goes
with it.

### Export to Files

1. Settings → Export everything. When the share sheet opens, choose Save to Files → On My iPhone.
2. In the Files app, tap the zip to expand it. Open `README.txt`, `journal.json` and a few files
   in `audio/`.

Should: the progress shows while the zip is written. The zip has every entry's audio (named by
date and time) and `journal.json` with each entry's transcript and word times, plus kept moments.
The audio files play in Files. Deleted entries aren't in it.

## Paywall states

Use the development build. Set each state from Settings → Development tools → Plus state, or set
the trial start to 13 or 15 days ago to reach the states through the real trial clock.

1. **Trial (13 days ago):** Settings and the paywall say the trial has 1 day left. Recording and
   Ask work.
2. **Expired (15 days ago):** the paywall says "Your free trial has ended". Tapping record or the
   Ask box opens the paywall. Every entry still plays, opens in Moment, can be kept, shared as a
   clip and exported, and can be deleted.
3. **Plus:** buy with the stub. The paywall says "You have Oncesaid Plus", and recording and Ask
   work again.
4. **The paywall itself:** each plan shows its price and period, the 14 free days, that it renews
   until cancelled in Settings at least 24 hours before the period ends, Restore purchases, and
   Terms of Use and Privacy Policy links that open. The close button is always visible. The
   Privacy Policy link only resolves once oncesaid.app is registered and the site is deployed
   (see `decisions.md`), so until then check that it opens the right address.

Once RevenueCat and App Store Connect are set up, repeat 3 and Restore purchases with a Sandbox
Apple Account on a Release build that has `EXPO_PUBLIC_REVENUECAT_IOS_KEY` set.

## VoiceOver

Turn on VoiceOver (Settings → Accessibility → VoiceOver, or triple-click the side button if the
shortcut is set) and go through onboarding, Record, Days, Ask, Moment, Share, Kept, Settings,
Export and the paywall.

Should: every button reads a clear name (record, the three tabs, play, Full, Keep, Share, the
search box, each result's play button). Starting and finishing a recording is possible without
sight, and the timer and live words can be reached. Results read their date and quote. Nothing
on a screen is unreachable or read twice. Repeat a quick pass with the largest text size
(Settings → Accessibility → Display & Text Size → Larger Text) and check the record button, tab
labels and Ask box stay on screen.

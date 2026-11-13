# Architecture

## Folder map

| Path               | What it holds                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `apps/app`         | The Expo app: Expo SDK 58, Expo Router. Routes in `app/` only pick a screen from `src/`.              |
| `apps/app/modules` | Local native modules (Swift, iOS): `record`, `transcribe`, `embed`, `clip`. See `.docs/plan-v1.md`.   |
| `apps/site`        | The Astro website: landing, privacy, support and account deletion, which the stores need.             |
| `packages/core`    | Plain TypeScript with tests, used by the app: word timings, search moments, playback and clip ranges. |
| `brand/`           | Icon, wordmark and store screenshot sources.                                                          |
| `.docs/`           | Architecture, decisions, plans.                                                                       |
| `.scratchpad/`     | Design explorers: `directions.html` (the chosen design is direction A) and `names.html`.              |

There's no API. Cloud backup will add `apps/api` on the same stack as LingerCam (Hono on Render,
Neon Postgres, Cloudflare R2), as described in `recording-and-storage.md`.

## Rules

- `packages/core` imports nothing from the repo and nothing from React or Expo. ESLint enforces it.
- Apps never import each other.
- One file per concept. Tests sit beside the file they test.
- The phone's SQLite database and audio files are the journal. Nothing in the app waits on the
  network.

## Core

- `words.ts`: a spoken word with its start and end time, finding the word at a time, joining words
  into text.
- `moments.ts`: overlapping passages of about 48 words that search indexes and returns.
- `playback.ts`: where a result starts playing (3 seconds before the match, at a word boundary)
  and the range of a shared clip (up to 30 seconds).

## Versions

iPhone only, iOS 26.0 minimum. Pinned in `pnpm-workspace.yaml` and kept in step with `../lingercam` and `../smallwares`: Expo SDK
58, React Native 0.88, React 19.3, TypeScript 6.0, Node 26, pnpm 10.33.

## Ports

| Port                     | Use                                                     |
| ------------------------ | ------------------------------------------------------- |
| 8160                     | Website (Astro)                                         |
| 8163                     | Metro                                                   |
| 8161, 8162, 8164 to 8169 | Reserved: API, Postgres and storage when backup arrives |

## Brand

- **Name:** Oncesaid. Store title "Oncesaid: Voice Journal". Bundle id and package `app.oncesaid`.
- **Design:** Squared paper. A warm sheet `#fbfaf6` with a 20 pt grid `#dbe3ea`, ink `#23262d`,
  soft `#5d6370`, faint `#9aa1ad`, and one red `#c43d22` with its wash `#fbe3dc`. The red is
  only ever the voice: the pen line, the record dot, a matched phrase.
- **Type:** Kalam for what you said, Schibsted Grotesk for labels and times, both under the OFL
  and embedded by the `expo-font` plugin from `apps/app/assets/fonts/`. Use them through `FONT`
  in `apps/app/src/paper.ts` (PostScript names).
- **Shape:** hard ink outlines, 14 pt corners, round ink buttons, a solid offset shadow on the
  share card. No blur and no gradients.
- **Motion:** the pen line draws as you speak; a search runs as a red streak along a grid line.
- Tokens live in `apps/app/src/paper.ts` and the site's `layout.astro`.

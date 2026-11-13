# Working on Oncesaid

Read `.docs/architecture.md` before changing anything. It holds the folder map, the rules, the
versions, the ports and the brand. `.docs/decisions.md` records what's been decided and when, and
`.docs/recording-and-storage.md` is the plan for recording, local storage and cloud backup.

- Local first: every feature works on the phone with no account and no connection. The cloud is an
  end-to-end encrypted copy, never the source of truth.
- Simplicity first: one file per concept, no `utils`, `helpers`, `types` or `components` folders,
  no barrel files, routes only pick a screen from `src/`.
- `packages/core` is plain TypeScript and imports nothing from the repo. Apps never import each
  other.
- Tests sit beside the code they test. Run `pnpm check` before calling something done.
- Style: 4 spaces, double quotes, semicolons, width 100, no `any`, no `console` in app code, no
  `void` on floating promises, comments only for a non-obvious reason, no phase numbers in code.
- Local ports are 8160 to 8169 only.
- The design is Squared paper (`.scratchpad/directions.html`, direction A). Red is only ever the
  voice. Oncesaid must not share a face with LingerCam or lumischool (App Store guideline 4.3).
- User-facing copy is plain, warm and precise, with no em dashes. Follow `~/.claude/writing-voice.md`.
- Commits are single-line plain sentences with no co-author or attribution trailer.
- Decisions that change the plan get a dated entry in `.docs/decisions.md`.

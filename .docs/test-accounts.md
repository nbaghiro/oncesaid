# Test accounts

Two regular accounts that `pnpm --filter api seed` creates in the local API's database. Nothing
in the app or the API treats them differently from anyone else's account: they sign in on the
same screens, with an email code, and their backup is encrypted the way a phone encrypts one.

| Email                    | Sign-in code | Recovery code                   | Backup                                  |
| ------------------------ | ------------ | ------------------------------- | --------------------------------------- |
| `nora.kemp@example.org`  | `418207`     | `XZPT-0ZPW-8ENY-WK26-1KE8-F2FE` | 136 entries from January to yesterday   |
| `theo.marsh@example.org` | `730594`     | None until backup is turned on  | None: turning backup on makes a new key |

## How they work

- **Sign-in codes are server config.** `REVIEW_ACCOUNTS` in `apps/api/.env` lists `email:code`
  pairs that sign in with a fixed code and get no email, the same mechanism LingerCam uses for App
  Review (`REVIEW_EMAIL` and `REVIEW_CODE`, generalised to a list). `apps/api/.env.example` has
  both accounts. Locally, a code for any other address is written to the API's log.
- **Nora's backup is the old sample journal.** The seed reads `apps/api/seed/` (the spoken
  audio, peaks and SpeechTranscriber transcripts that used to load straight onto the phone),
  makes a random journal key, wraps it with the recovery code above, and seals every entry with
  `@oncesaid/core`, so it's exactly what a phone would have uploaded. The entries are dated
  relative to the day the seed first ran.
- **Restoring:** on an empty journal, Days offers "Restore from a backup". Sign in as Nora, type
  the recovery code, and the 136 entries download and decrypt into the phone's journal.
- **Backing up:** sign in as Theo from "Back them up" under the year on Days. The phone makes a
  key, shows a new recovery sheet once, and copies the journal.

## Keeping them as described

The seed is idempotent: running it again leaves Nora's backup alone while it's complete and
opens with the recovery code above, and removes any backup Theo has. `pnpm api` runs it on every
start. `pnpm --filter api seed -- --fresh` rebuilds Nora's backup with entries dated from today.

The Maestro flows leave both accounts as the seed made them: `02-restore` turns backup off after
restoring Nora's journal, so later recordings aren't copied into it, and `12-backup` deletes
Theo's backup and account at the end (signing in again recreates it).

These codes are for local development only. A deployed API gets its own `REVIEW_ACCOUNTS`, with
the App Review login and nothing else.

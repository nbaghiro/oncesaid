# Oncesaid

A voice journal. You talk about your day; later you ask what you said, in your own words, and
Oncesaid plays back the moment in your own voice. Recording, transcription and search all run on
the phone. Published by GalleoApp, Inc.

## Running it

```sh
pnpm install
pnpm api                        # Postgres and storage in docker, the seed, the API on 8162
pnpm check                      # format, lint, typecheck and tests (needs the docker services)
pnpm --filter app ios           # build and run on the iOS simulator (Metro on 8163)
pnpm --filter site dev          # the website on http://127.0.0.1:8160
```

The app needs a development build (`expo-dev-client`), because recording and transcription use
native modules that Expo Go doesn't include. Copy `apps/app/.env.example` and
`apps/api/.env.example` to `.env` beside them for the backup; the test accounts are in
`.docs/test-accounts.md`.

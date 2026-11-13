# Oncesaid

A voice journal. You talk about your day; later you ask what you said, in your own words, and
Oncesaid plays back the moment in your own voice. Recording, transcription and search all run on
the phone. Published by GalleoApp, Inc.

## Running it

```sh
pnpm install
pnpm check                      # format, lint, typecheck and tests
pnpm --filter app ios           # build and run on the iOS simulator (Metro on 8163)
pnpm --filter site dev          # the website on http://127.0.0.1:8160
```

The app needs a development build (`expo-dev-client`), because recording and transcription use
native modules that Expo Go doesn't include.

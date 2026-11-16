# Website

`apps/site` is oncesaid.app: a static Astro site with no framework on the page. It's the Cards
design (`balanced-c.html` in the marketing explorer) with the Notes background, and it presents
Oncesaid for both iPhone and Android.

## Pages

| Path        | What it is                                                                          |
| ----------- | ----------------------------------------------------------------------------------- |
| `/`         | The landing page: the fan, a strip of screens, a row of four, privacy, pricing, FAQ |
| `/get/`     | Where every store link goes until the listings exist (below)                        |
| `/support/` | Questions, contact, getting the app, restore, cancel, refunds, deleting your data   |
| `/privacy/` | The privacy policy, effective 14 November 2026                                      |
| `/terms/`   | The terms of use, including Apple's and Google Play's terms                         |
| 404         | `404.html`, kept out of search results                                              |

The home page is the Fan design (`clean-a.html` in the marketing explorer): the five phones in an
arc, then "Inside the app" (`home-strip.astro`), a sideways strip of eleven screens captioned like
figures, then a row of four phones for Record, Days, Ask and Listen (`home-row.astro`), then
privacy, pricing, questions and the close from the other `home-*.astro` files. A small script in
the strip sizes it to a whole, odd number of phones and opens it on the middle one. Every phone is
`phone.astro` around a screen in `public/shots/`, made from `.docs/design/shots/` with
`cwebp -q 88 -m 6 -resize 840 1826`.

`sitemap.xml` comes from `src/pages/sitemap.xml.ts`, and `robots.txt`, the icons, `og.png`, the
fonts and the screenshots are in `public/`.

The only scripts are the reveal (`src/reveal.ts`), the strip's sizing, the Notes art (`src/notes-art.ts`, drawn in the
browser because its bands follow each section's height), and on `/get/` the waitlist form
(`src/waitlist.ts`) and the store redirect (`src/store-redirect.ts`).

Fonts are self-hosted WOFF2 subsets of Kalam and Schibsted Grotesk, both under the SIL Open Font
License, which allows embedding and redistribution; the licences sit beside the files. They were
made from the app's TTFs in `apps/app/assets/fonts/` with `pyftsubset` (Latin, Latin-1 and general
punctuation). The App Store badge is Apple's official artwork as paths. The Google Play badge is
drawn to Google's layout with the Play logo's colours, with its words set as text; swap in
Google's official artwork from Google's badge page when it's to hand.

## Build-time settings

All three are read at build time, so changing one needs a new build.

| Variable                | Effect                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `PUBLIC_APP_STORE_URL`  | The App Store listing. Unset, every App Store badge links to `/get/`.                 |
| `PUBLIC_PLAY_STORE_URL` | The Google Play listing. Unset, every Google Play badge links to `/get/`.             |
| `PUBLIC_WAITLIST_URL`   | Where `/get/` posts sign-ups. Unset, the form shows its error with the support email. |

The header's Get Oncesaid pill always links to `/get/`.

`/get/` changes with the listings:

- **Neither set:** the waitlist, with an optional choice of iPhone or Android.
- **One set:** that store's badge, and the waitlist for the other phone, with the platform fixed.
- **Both set:** both badges and no form.

When a listing is set, an iPhone that opens `/get/` goes straight to the App Store and an Android
phone to Google Play, by user agent. A phone whose store isn't set, and any computer, stays on the
page.

## The waitlist endpoint

The endpoint is `POST https://api.oncesaid.app/v1/waitlist` (`apps/api/src/waitlist.ts`), and
`render.yaml` sets `PUBLIC_WAITLIST_URL` to it for the site's build. It does what this list asks:

- Accept `POST` with `Content-Type: application/json` and this body:

    ```json
    { "email": "person@example.com", "source": "get", "platform": "iphone" }
    ```

    `email` is what the person typed, trimmed, and the browser has checked it looks like an email
    address. `source` is the page the form is on (`"get"` today). `platform` is `"iphone"`,
    `"android"` or `null` when the person didn't choose.

- Answer a CORS preflight from `https://oncesaid.app`: `Access-Control-Allow-Origin:
https://oncesaid.app`, `Access-Control-Allow-Methods: POST`, `Access-Control-Allow-Headers:
Content-Type`.
- Return any 2xx when the address is stored, including when it was already on the list, so a
  second sign-up still reads as success. Anything else, or no answer, shows the error, which asks
  the person to try again or email support@oncesaid.app.
- Validate the address again and limit requests per IP, since the endpoint is public.
- Store the address, the platform, the source and the date, and nothing else. The privacy policy
  says the address is used for one message when Oncesaid is available to download and deleted
  after it's sent, or sooner on request.

## Before deploying

1. Done: the waitlist endpoint above, with `PUBLIC_WAITLIST_URL` set to it in `render.yaml`.
2. Done: oncesaid.app registered. Still to do: and support@oncesaid.app receiving mail.
3. The legal pages read over: the facts to confirm are in `decisions.md` (2026-11-14, the site).
4. Once the apps are live, `PUBLIC_APP_STORE_URL` and `PUBLIC_PLAY_STORE_URL`, and a new build.

Run the site locally with `pnpm --filter site dev` (port 8160) or `pnpm --filter site build` and
`astro preview --port 8161`.

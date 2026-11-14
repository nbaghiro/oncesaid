# Brand

Sources for the app icon, the wordmark and the store screenshots. The design they follow is in
`.docs/architecture.md` under Brand.

- `icon.svg` is the app icon: the Squared paper sheet and grid with the red pen line. The app uses
  a 1024 px PNG without transparency, rendered from it:

    ```sh
    rsvg-convert -w 1024 -h 1024 brand/icon.svg -o /tmp/icon.png
    magick /tmp/icon.png -background "#fbfaf6" -flatten -alpha off PNG24:apps/app/assets/icon.png
    ```

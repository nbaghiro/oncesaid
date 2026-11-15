# Brand

Sources for the app icon and the launch mark. The logo is "the year in squares" (see
`.docs/decisions.md`): a 3x3 grid of rounded squares, ink for recorded days, outlines for empty
days and today in red at the bottom right. The design it follows is in `.docs/architecture.md`
under Brand.

`render.mjs` writes every SVG here and renders the PNGs the app uses into `apps/app/assets/`. Edit
the script, not the SVGs, then run it from the repo root (it needs `rsvg-convert` and ImageMagick):

```sh
node brand/render.mjs
```

| Source                    | PNG in `apps/app/assets/` | Used for                                               |
| ------------------------- | ------------------------- | ------------------------------------------------------ |
| `icon.svg`                | `icon.png`                | The iOS icon: ink and red squares on paper             |
| `icon-dark.svg`           | `icon-dark.png`           | The iOS dark icon: paper squares and red today on ink  |
| `icon-tinted.svg`         | `icon-tinted.png`         | The iOS tinted icon: white squares on black, one tone  |
| `adaptive-foreground.svg` | `adaptive-foreground.png` | Android adaptive icon, over a paper background         |
| `adaptive-monochrome.svg` | `adaptive-monochrome.png` | Android themed icon                                    |
| `splash.svg`              | `splash.png`              | The native splash: the nine squares empty, 100 pt wide |

The icons draw the mark at 0.78 of the tile with 3.5 unit strokes and corners on a 100 unit
square, which is the rendering on the logo page (`.scratchpad/logos.html`, direction 3, on the
`logos` branch). They keep a plain ground, without the
grid, so the icon stays apart from lumischool's squared paper. The iOS icons have no alpha
channel; iOS applies the corner mask.

The splash hands over to `apps/app/src/launch.tsx`, which draws the same outlines and fills them
in. Its geometry constants must match `render.mjs`.

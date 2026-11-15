// Writes the year-in-squares SVGs in brand/ and renders the app's icon and splash PNGs from them.
// Run from the repo root: node brand/render.mjs (needs rsvg-convert and ImageMagick's magick).
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BRAND = "brand";
const ASSETS = "apps/app/assets";

const PAPER = "#fbfaf6";
const INK = "#23262d";
const RED = "#c43d22";

// The mark as the logo page draws it on a 100 by 100 square: 1 is a recorded day, 0 an empty
// day, 2 today. The same numbers are in apps/app/src/launch.tsx.
const DAYS = [1, 0, 1, 1, 1, 0, 0, 1, 2];
const SIDE = 18;
const PITCH = 25;
const START = 16;
const RADIUS = 3.5;
const STROKE = 3.5;
// The icon draws the mark at 0.78 of the tile, as the logo page does.
const ICON_SCALE = 0.78;
// Android shows the middle 72 of 108 dp, so the mark keeps the same share of what's visible.
const ADAPTIVE_SCALE = (ICON_SCALE * 72) / 108;

function squares(days, { ink, red, empty = ink }) {
    return days
        .map((day, index) => {
            const x = START + (index % 3) * PITCH;
            const y = START + Math.floor(index / 3) * PITCH;
            const color = day === 2 ? red : day === 1 ? ink : empty;
            const fill = day === 0 ? "none" : color;
            return `<rect x="${x}" y="${y}" width="${SIDE}" height="${SIDE}" rx="${RADIUS}" fill="${fill}" stroke="${color}" stroke-width="${STROKE}"/>`;
        })
        .join("\n    ");
}

function tile({ ground, scale, colors }) {
    const back = ground ? `\n  <rect width="100" height="100" fill="${ground}"/>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">${back}
  <g transform="translate(50 50) scale(${scale.toFixed(4)}) translate(-50 -50)">
    ${squares(DAYS, colors)}
  </g>
</svg>
`;
}

// The splash mark is the empty year: nine outlines, cropped to the outside of their strokes.
// The launch animation fills them in on top.
const EDGE = START - STROKE / 2;
const SPAN = 2 * PITCH + SIDE + STROKE;
const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="${EDGE} ${EDGE} ${SPAN} ${SPAN}">
  ${squares([0, 0, 0, 0, 0, 0, 0, 0, 0], { ink: INK, red: INK })}
</svg>
`;

const outputs = [
    ["icon", tile({ ground: PAPER, scale: ICON_SCALE, colors: { ink: INK, red: RED } }), true],
    ["icon-dark", tile({ ground: INK, scale: ICON_SCALE, colors: { ink: PAPER, red: RED } }), true],
    [
        "icon-tinted",
        tile({ ground: "#000000", scale: ICON_SCALE, colors: { ink: "#ffffff", red: "#ffffff" } }),
        true,
    ],
    [
        "adaptive-foreground",
        tile({ ground: null, scale: ADAPTIVE_SCALE, colors: { ink: INK, red: RED } }),
        false,
    ],
    [
        "adaptive-monochrome",
        tile({ ground: null, scale: ADAPTIVE_SCALE, colors: { ink: "#ffffff", red: "#ffffff" } }),
        false,
    ],
    ["splash", splash, false],
];

const work = mkdtempSync(join(tmpdir(), "oncesaid-brand-"));
for (const [name, svg, opaque] of outputs) {
    const source = join(BRAND, `${name}.svg`);
    writeFileSync(source, svg);
    const raw = join(work, `${name}.png`);
    execFileSync("rsvg-convert", ["-o", raw, source]);
    const png = join(ASSETS, `${name}.png`);
    // App Store icons can't have an alpha channel; the others keep theirs.
    const flatten = opaque ? ["-alpha", "off", "-define", "png:color-type=2"] : [];
    execFileSync("magick", [raw, ...flatten, "-strip", png]);
}

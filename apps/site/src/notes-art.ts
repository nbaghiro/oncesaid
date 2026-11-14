/**
 * The background art: lines from sample entries written up the page's edges in the hand, like
 * notes in a margin, with a large faint quote mark now and then. The page is cut into bands at its
 * own sections, so the notes sit beside the content they belong to. It's drawn in the browser
 * because the bands depend on how tall each section turns out at the visitor's width.
 */

const INK = "#23262d";
const NOTES = [
    "Mom called about the garden again.",
    "Walked the long way round the lake after work.",
    "First pancakes in the new pan this morning.",
    "Long day at the studio.",
    "Ran 5 kilometers without stopping.",
    "Can't sleep again.",
    "Spent the afternoon digging the new bed.",
    "Long phone call with Layla tonight.",
    "Dad's birthday dinner, everyone came.",
    "Finally fixed the bike chain.",
    "Rain all day, read on the couch.",
    "Sam lost his first tooth.",
];
const SECTIONS = "header, section, footer, .prose h2";
const MIN_BAND = 420;

type Band = { y: number; h: number; i: number; w: number };

/** A small seeded generator, so the art is the same on every visit at the same width. */
function seeded(seed: number): () => number {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
    };
}

const fixed = (n: number) => n.toFixed(1);

/** How far down each margin the last note reaches, so the next one can't run into it. */
type Margins = { left: number; right: number };

function band(b: Band, r: () => number, small: boolean, margins: Margins): string {
    let out = "";
    if (!small) {
        for (let k = 0; k < 3; k++) {
            const left = (b.i + k) % 2 === 0;
            const text = NOTES[(b.i * 3 + k) % NOTES.length] ?? "";
            const x = left ? 40 + r() * 16 : b.w - 40 - r() * 16;
            const y = b.y + b.h * (k < 2 ? 0.15 + 0.4 * r() : 0.6 + 0.3 * r());
            const turn = left ? -90 + (r() - 0.5) * 4 : 90 + (r() - 0.5) * 4;
            const size = 24 + r() * 6;
            // Written up the margin, a note is about half its font size wide per letter.
            const half = text.length * size * 0.26;
            const side = left ? "left" : "right";
            if (y - half < margins[side] + 48) continue;
            margins[side] = y + half;
            out += `<text x="${fixed(x)}" y="${fixed(y)}" text-anchor="middle" font-family="Kalam, cursive" font-size="${fixed(size)}" fill="${INK}" fill-opacity="0.17" transform="rotate(${fixed(turn)} ${fixed(x)} ${fixed(y)})">${text}</text>`;
        }
    }
    if (b.i % 2 === 1 || small) {
        const x = b.i % 4 === 1 ? b.w * 0.03 : b.w * (small ? 0.62 : 0.78);
        out += `<text x="${fixed(x)}" y="${fixed(b.y + b.h * 0.6)}" font-family="Kalam, cursive" font-weight="700" font-size="${small ? 200 : 320}" fill="${INK}" fill-opacity="0.045">“</text>`;
    }
    return out;
}

/** The tops of the page's sections, merged so each band is at least MIN_BAND tall. */
function sectionTops(): number[] {
    const ys = [...document.querySelectorAll(SECTIONS)]
        .map((el) => Math.round(el.getBoundingClientRect().top + window.scrollY))
        .sort((a, b) => a - b);
    const tops = [0];
    let last = 0;
    for (const y of ys) {
        if (y - last < MIN_BAND) continue;
        tops.push(y);
        last = y;
    }
    return tops;
}

function draw(w: number, height: number): string {
    const tops = sectionTops();
    const small = w < 700;
    const margins: Margins = { left: -Infinity, right: -Infinity };
    let body = "";
    tops.forEach((y, i) => {
        const h = (tops[i + 1] ?? height) - y;
        if (h < 120) return;
        body += band({ y, h, i, w }, seeded(1009 * (i + 1) + 5 * 97), small, margins);
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}" aria-hidden="true">${body}</svg>`;
}

export function startNotesArt(): void {
    const layer = document.createElement("div");
    layer.className = "art-layer";
    document.body.prepend(layer);

    const paint = () => {
        const w = document.documentElement.clientWidth;
        layer.style.height = "0px";
        const h = document.documentElement.scrollHeight;
        layer.style.height = `${h}px`;
        layer.innerHTML = draw(w, h);
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
        clearTimeout(timer);
        timer = setTimeout(paint, 150);
    };
    paint();
    let width = window.innerWidth;
    window.addEventListener("resize", () => {
        if (window.innerWidth === width) return;
        width = window.innerWidth;
        later();
    });
    new ResizeObserver(later).observe(document.body);
    document.fonts.ready.then(later, later);
}

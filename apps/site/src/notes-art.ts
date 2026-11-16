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
    "Coffee with Ada.",
    "Blackberries by the fence.",
    "Fog on the lake.",
    "New shoes, sore feet.",
    "Mom's soup recipe, finally.",
    "Train was late again.",
    "Layla called from Lisbon.",
    "First frost.",
];
const SECTIONS = "header, section, footer, .prose h2";
// Anything a note must not be drawn over.
const CONTENT = "h1, h2, h3, p, li, a, img, .iphone, .stores, table, .reel";

type Box = { l: number; r: number; t: number; b: number };
let blocked: Box[] = [];

function contentBoxes(): Box[] {
    return [...document.querySelectorAll(CONTENT)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({
            l: r.left - 8,
            r: r.right + 8,
            t: r.top + window.scrollY - 8,
            b: r.bottom + window.scrollY + 8,
        }));
}

/** A note written up the margin covers a tall, narrow box centred on (x, y). */
function clear(x: number, y: number, half: number, size: number): boolean {
    const box = { l: x - size * 0.7, r: x + size * 0.7, t: y - half, b: y + half };
    return !blocked.some((c) => box.l < c.r && box.r > c.l && box.t < c.b && box.b > c.t);
}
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
type Margins = Record<string, number>;

function band(b: Band, r: () => number, small: boolean, margins: Margins): string {
    let out = "";
    if (!small) {
        let n = b.i * 7;
        // Lanes spread evenly across the empty margin: one on narrow windows, up to four on wide.
        const room = (b.w - 1180) / 2 - 40;
        const count = Math.max(1, Math.min(4, Math.floor(room / 80) + 1));
        const lanes = Array.from({ length: count }, (_, k) =>
            count === 1 ? 0 : (k * Math.max(0, room - 30)) / (count - 1),
        );
        for (const left of [b.i % 2 === 0, b.i % 2 !== 0]) {
            for (const [lane, at] of lanes.entries()) {
                const key = `${left ? "left" : "right"}${lane}`;
                // The same number of notes in every lane on both sides, so the margins balance:
                // try a few heights along the band, top to bottom, until the lane has its share.
                const want = count >= 3 ? 2 - (lane % 2) : 2;
                const ys = Array.from({ length: 10 }, () => b.y + b.h * (0.04 + 0.92 * r())).sort(
                    (a, c) => a - c,
                );
                let placed = 0;
                for (const y of ys) {
                    if (placed >= want) break;
                    const text = NOTES[n++ % NOTES.length] ?? "";
                    const size = 19 + r() * 10;
                    // Written up the margin, a note is about half its font size wide per letter.
                    const half = text.length * size * 0.26;
                    const last = margins[key] ?? -Infinity;
                    if (y - half < last + 28 || y + half > b.y + b.h + 60) continue;
                    const inset = 30 + at + (r() - 0.5) * 18;
                    const x = left ? inset : b.w - inset;
                    if (!clear(x, y, half, size)) continue;
                    margins[key] = y + half;
                    placed += 1;
                    const turn = left ? -90 + (r() - 0.5) * 5 : 90 + (r() - 0.5) * 5;
                    const ink = 0.12 + r() * 0.06;
                    out += `<text x="${fixed(x)}" y="${fixed(y)}" text-anchor="middle" font-family="Kalam, cursive" font-size="${fixed(size)}" fill="${INK}" fill-opacity="${ink.toFixed(3)}" transform="rotate(${fixed(turn)} ${fixed(x)} ${fixed(y)})">${text}</text>`;
                }
            }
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
    const margins: Margins = {};
    blocked = contentBoxes();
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

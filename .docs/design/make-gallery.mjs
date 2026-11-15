// Builds .docs/design from a run of flow/gallery.yaml: numbered PNG originals in shots/, 840 px
// WebP copies in shots/web/ (the size the site uses) and index.html. Run by make.sh.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [from] = process.argv.slice(2);
const here = new URL(".", import.meta.url).pathname;
const shots = join(here, "shots");
const web = join(shots, "web");

const AREAS = [
    {
        title: "Onboarding",
        screens: [
            [
                "onboarding-intro",
                "Welcome",
                "The first page, with a sample entry drawing its pen line.",
            ],
            ["onboarding-private", "Private", "The second page: the journal stays on the phone."],
            [
                "onboarding-permissions",
                "Permissions",
                "The microphone and speech requests, before either is answered.",
            ],
            [
                "onboarding-microphone-prompt",
                "Microphone prompt",
                "The iOS request the app raises from that page.",
            ],
            ["onboarding-allowed", "Allowed", "Both permissions granted, ready to start."],
        ],
    },
    {
        title: "Record",
        screens: [
            ["record-idle", "Ready", "The Record screen before a recording."],
            [
                "record-recording",
                "Recording",
                "Words appearing as they're spoken, with the live pen line.",
            ],
            ["record-notice", "Near the limit", "The note shown 25 minutes into a recording."],
            [
                "record-call",
                "Paused for a call",
                "A recording paused by a call, with Continue and Finish.",
            ],
            [
                "record-storage",
                "Phone full",
                "A recording stopped because the phone is out of space.",
            ],
            ["record-saving", "Saving", "The moment between stopping and the entry being saved."],
            ["record-saved", "Saved", "The entry is saved and waiting in Days."],
            [
                "record-limit",
                "30 minute limit",
                "An entry that reached 30 minutes and saved itself.",
            ],
            ["record-microphone", "No microphone", "Microphone access was turned off in Settings."],
            ["record-expired", "Trial ended", "Recording needs Plus once the trial ends."],
        ],
    },
    {
        title: "Days",
        screens: [
            [
                "days-empty",
                "Empty journal",
                "Days before the first entry, with the way to restore a backup.",
            ],
            [
                "days",
                "Days",
                "Ten weeks of squares, darker on busier days, and the latest entries.",
            ],
            [
                "days-year",
                "The year",
                "Every day since January, shaded by how many entries it has.",
            ],
            ["days-scrolled", "Scrolled", "Further down the list of entries."],
            [
                "days-delete-confirm",
                "Delete an entry",
                "The confirmation after a long press on an entry.",
            ],
        ],
    },
    {
        title: "Moment",
        screens: [
            [
                "moment-reading",
                "Reading",
                "A moment opened from Ask, ready to play from the matched words.",
            ],
            [
                "moment-playing",
                "Playing",
                "Each word lights up as it plays, and the pen line turns red.",
            ],
            ["moment-played", "Played", "The moment after it has played to the end."],
            ["moment-full-entry", "Full", "Full plays the whole entry from its start."],
            ["moment-kept", "Kept", "A kept moment, opened from Kept."],
            ["moment-entry", "From Days", "An entry opened from the Days list, already kept."],
        ],
    },
    {
        title: "Ask",
        screens: [
            ["ask-empty", "Ask", "Ask before a question."],
            ["ask-typing", "Typing", "A question being typed."],
            ["ask-results", "Results", "Four moments for a question about Mom and the tomatoes."],
            ["ask-results-lake", "More results", "Three moments for walks by the lake."],
            ["ask-no-results", "Nothing found", "A question the journal has no answer to."],
            ["ask-locked", "Trial ended", "Ask needs Plus once the trial ends."],
        ],
    },
    {
        title: "Kept",
        screens: [
            ["kept-empty", "Nothing kept", "Kept before any moment is kept."],
            ["kept", "Kept moments", "Three kept moments, ready to play."],
            [
                "kept-remove-confirm",
                "Remove",
                "The confirmation after a long press on a kept moment.",
            ],
        ],
    },
    {
        title: "Share",
        screens: [
            ["share", "Share", "One moment as a captioned card."],
            ["share-making-clip", "Making the clip", "The clip being made on the phone."],
            ["share-sheet-clip", "Clip", "The iOS share sheet with the finished clip."],
            ["share-sheet-audio", "Audio only", "The iOS share sheet with just the audio."],
        ],
    },
    {
        title: "Settings",
        screens: [
            ["settings", "Settings", "Plus, export and the transcription language."],
            [
                "settings-scrolled",
                "Privacy and about",
                "The rest of Settings. The last row, Development tools, is only in development builds.",
            ],
            ["export", "Export", "Exporting every entry as one zip."],
        ],
    },
    {
        title: "Plus",
        screens: [
            ["paywall-trial", "In the trial", "Plus during the free trial, with both plans."],
            ["paywall-plus", "Plus active", "Plus for someone who has it."],
            ["paywall-expired", "Trial ended", "Plus after the trial has ended."],
        ],
    },
    {
        title: "Restore",
        screens: [
            [
                "restore-sign-in",
                "Sign in",
                "Restoring starts by signing in to the account the backup is in.",
            ],
            [
                "restore-code",
                "Recovery code",
                "The backup's days hatched in the year, waiting for the code from the recovery sheet.",
            ],
            [
                "restore-wrong",
                "A wrong code",
                "A dashed field and a plain sentence in ink. Nothing is downloaded.",
            ],
            [
                "restore-progress",
                "Restoring",
                "Each day turns from hatched to ink as its entries are opened on the phone.",
            ],
            ["restore-done", "Back", "All 136 entries are on the phone, and backup carries on."],
        ],
    },
    {
        title: "Backup",
        screens: [
            [
                "backup-entry",
                "The way in",
                "Under the year on Days: the entries are only on this phone.",
            ],
            [
                "backup-sign-in",
                "Sign in",
                "An entry becomes a hatched square, then a stored copy. Email only until Apple and Google are set up.",
            ],
            [
                "backup-stored",
                "What's stored",
                "What the backup service keeps, and what it never gets.",
            ],
            [
                "backup-offline",
                "No connection",
                "The service couldn't be reached. The journal on the phone is unchanged.",
            ],
            [
                "backup-code",
                "The code",
                "The six digits in squares on the grid, with the resend countdown.",
            ],
            ["backup-code-wrong", "A wrong code", "Dashed squares and a plain sentence in ink."],
            [
                "backup-recovery",
                "Recovery sheet",
                "The code that wraps the journal key, shown once to save as an image.",
            ],
            [
                "backup-on",
                "Backup is on",
                "The year fills with hatching as each day's entries are encrypted and copied.",
            ],
            [
                "backup-done",
                "Up to date",
                "Every entry copied. This stays as the backup's status page.",
            ],
            [
                "backup-delete-confirm",
                "Delete",
                "Deleting the backup and the account, which leaves the journal on the phone.",
            ],
        ],
    },
];

rmSync(shots, { recursive: true, force: true });
mkdirSync(web, { recursive: true });
const missing = [];
let number = 0;
for (const area of AREAS) {
    area.items = [];
    for (const [name, title, about] of area.screens) {
        const source = join(from, `${name}.png`);
        if (!existsSync(source)) {
            missing.push(name);
            continue;
        }
        number += 1;
        const file = `${String(number).padStart(2, "0")}-${name}`;
        copyFileSync(source, join(shots, `${file}.png`));
        execFileSync("cwebp", [
            "-quiet",
            "-q",
            "88",
            "-m",
            "6",
            "-resize",
            "840",
            "0",
            source,
            "-o",
            join(web, `${file}.webp`),
        ]);
        area.items.push({ file, title, about });
    }
}
const extra = readdirSync(from).filter(
    (f) => f.endsWith(".png") && !AREAS.some((a) => a.screens.some(([n]) => `${n}.png` === f)),
);

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const sections = AREAS.filter((area) => area.items.length > 0)
    .map(
        (area) => `        <section>
            <h2>${area.title}</h2>
            <div class="screens">
${area.items
    .map(
        (item) => `                <figure>
                    <a class="iphone" href="shots/${item.file}.png">
                        <img src="shots/web/${item.file}.webp" alt="${escape(item.about)}" width="840" height="1826" loading="lazy" />
                    </a>
                    <figcaption>
                        <b>${escape(item.title)}</b>
                        <span>${escape(item.about)}</span>
                        <a href="shots/${item.file}.png">${item.file}.png</a>
                    </figcaption>
                </figure>`,
    )
    .join("\n")}
            </div>
        </section>`,
    )
    .join("\n");

writeFileSync(
    join(here, "index.html"),
    `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Oncesaid screens</title>
        <link rel="stylesheet" href="gallery.css" />
    </head>
    <body>
        <header>
            <p class="kicker">Oncesaid, every screen</p>
            <h1>The app, screen by screen</h1>
            <p>
                Real screenshots from the iPhone 17 Pro simulator. The journal is a seeded test
                account's encrypted backup (136 entries since January), restored through the app's own
                screens. Each phone links to its full-size PNG. Regenerate with
                <code>.docs/design/make.sh</code>.
            </p>
        </header>
${sections}
    </body>
</html>
`,
);
console.log(`${number} screens`);
if (missing.length > 0) console.log(`not captured: ${missing.join(", ")}`);
if (extra.length > 0) console.log(`captured but not listed: ${extra.join(", ")}`);

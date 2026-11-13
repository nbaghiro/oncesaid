// Writes peaks.bin bytes for a 16-bit mono WAV, the same way the record module does: the loudest
// sample in each 20 ms window, mapped from -50 dBFS..0 dBFS to 0..255.
import { readFileSync, writeFileSync } from "node:fs";

const [input, output] = process.argv.slice(2);
const wav = readFileSync(input);
let offset = 12;
let rate = 44100;
let data = null;
while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "fmt ") rate = wav.readUInt32LE(offset + 12);
    if (id === "data") data = wav.subarray(offset + 8, offset + 8 + size);
    offset += 8 + size + (size % 2);
}
if (data === null) throw new Error(`${input} has no data chunk.`);

const window = Math.round(rate / 50);
const samples = data.length / 2;
const bytes = new Uint8Array(Math.ceil(samples / window));
for (let index = 0; index < bytes.length; index++) {
    let peak = 0;
    const end = Math.min(samples, (index + 1) * window);
    for (let sample = index * window; sample < end; sample++) {
        peak = Math.max(peak, Math.abs(data.readInt16LE(sample * 2) / 32768));
    }
    const value = peak > 0 ? Math.min(Math.max((20 * Math.log10(peak) + 50) / 50, 0), 1) : 0;
    bytes[index] = Math.round(value * 255);
}
writeFileSync(output, bytes);

import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { ASCII_TOOLS } from "../src/lib/config.ts";

const { source: SOURCE, sha256, font: FONT, licence: LICENCE } = ASCII_TOOLS.atlas;
const FIRST = 0x20;
const LAST = 0x7e;
const { regions: REGIONS, rows: ROWS } = ASCII_TOOLS.atlas;
const out = new URL("../src/ascii/", import.meta.url);

function untar(buffer) {
    const files = new Map();
    for (let at = 0; at + 512 <= buffer.length;) {
        const field = (start, length) =>
            buffer.toString("latin1", at + start, at + start + length).replace(/\0.*$/s, "");
        const name = field(0, 100);
        if (!name) break;
        const size = parseInt(field(124, 12).trim() || "0", 8);
        files.set(name.split("/").pop(), buffer.subarray(at + 512, at + 512 + size));
        at += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
}

function parseBdf(text) {
    const lines = text.split(/\r?\n/);
    const value = (key) =>
        lines
            .find((l) => l.startsWith(`${key} `))
            ?.split(" ")
            .slice(1);
    const [width, height] = value("FONTBOUNDINGBOX").map(Number);
    const ascent = Number(value("FONT_ASCENT")[0]);
    const glyphs = new Map();
    for (let i = 0; i < lines.length; i++) {
        if (!lines[i].startsWith("STARTCHAR")) continue;
        let code = -1;
        let box = [0, 0, 0, 0];
        for (; !lines[i].startsWith("BITMAP"); i++) {
            if (lines[i].startsWith("ENCODING ")) code = Number(lines[i].split(" ")[1]);
            if (lines[i].startsWith("BBX ")) box = lines[i].split(" ").slice(1).map(Number);
        }
        const [w, h, dx, dy] = box;
        const rows = new Uint8Array(height);
        for (let r = 0; r < h; r++) {
            const bits = parseInt(lines[++i], 16) >> (Math.ceil(w / 8) * 8 - w);
            const y = ascent - dy - h + r;
            if (y >= 0 && y < height) rows[y] = (bits << (width - w - dx)) & 0xff;
        }
        glyphs.set(code, rows);
    }
    return { width, height, glyphs };
}

const hex = (bytes) => Buffer.from(bytes).toString("hex");

const tarball = Buffer.from(await (await fetch(SOURCE)).arrayBuffer());
if (createHash("sha256").update(tarball).digest("hex") !== sha256)
    throw new Error("the Terminus tarball does not match its pinned SHA-256");
const archive = untar(gunzipSync(tarball));
const font = parseBdf(archive.get(FONT).toString("latin1"));
if (font.width !== 8) throw new Error(`expected an 8 px wide font, got ${font.width}`);
const { width } = font;
const { height } = ROWS;

const chars = [];
const bits = [];
const cover = [];
for (let code = FIRST; code <= LAST; code++) {
    const rows = font.glyphs.get(code)?.subarray(ROWS.top, ROWS.top + height);
    if (!rows) throw new Error(`missing glyph ${code}`);
    chars.push(String.fromCharCode(code));
    bits.push(...rows);
    const rw = width / REGIONS.x;
    const rh = height / REGIONS.y;
    for (let ry = 0; ry < REGIONS.y; ry++)
        for (let rx = 0; rx < REGIONS.x; rx++) {
            let ink = 0;
            for (let y = 0; y < height; y++) {
                const share = Math.max(0, Math.min(y + 1, (ry + 1) * rh) - Math.max(y, ry * rh));
                for (let x = rx * rw; x < (rx + 1) * rw; x++)
                    ink += share * ((rows[y] >> (7 - x)) & 1);
            }
            cover.push(ink);
        }
}
const area = (width * height) / (REGIONS.x * REGIONS.y);
const shapes = cover.map((ink) => Math.round((255 * ink) / area));
const linear = Array.from({ length: 256 }, (_, v) => {
    const c = v / 255;
    return Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
});

await writeFile(
    new URL("atlas.ts", out),
    `export const ATLAS = {
    source: "Terminus Font 4.49.1, ${FONT}, SIL Open Font License 1.1",
    width: ${width},
    height: ${height},
    regionsX: ${REGIONS.x},
    regionsY: ${REGIONS.y},
    chars: ${JSON.stringify(chars.join(""))},
    bits: "${hex(bits)}",
    shapes: "${hex(shapes)}",
    linear: "${hex(new Uint8Array(new Uint16Array(linear).buffer))}",
} as const;
`,
);
await writeFile(new URL("OFL.txt", out), archive.get(LICENCE));
console.log(`${chars.length} glyphs ${width}x${height} from ${FONT}`);

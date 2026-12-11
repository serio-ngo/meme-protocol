import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import {
    caption,
    GLYPH,
    paint,
    printable,
    raster,
    stamp,
    type Preset,
} from "../src/ascii/index.ts";
import { ASCII, ASCII_MEMES, ASCII_STYLES } from "../src/lib/config.ts";

const mono: Preset = ASCII.versions.asciiMono;
const glow: Preset = ASCII.versions.asciiGlow;
const colour: Preset = ASCII.versions.asciiColour;

function image(width: number, height: number, pixel: (x: number, y: number) => number[]) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) rgba.set([...pixel(x, y), 255], (y * width + x) * 4);
    return rgba;
}

const noise = (seed: number) => () =>
    (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test("#201 AC4 the same input and preset give identical frames and bytes twice", () => {
    const next = noise(7);
    const rgba = image(240, 160, () => [next() * 255, next() * 255, next() * 255]);
    for (const preset of [mono, glow, colour]) {
        const [a, b] = [raster(rgba, 240, 160, preset), raster(rgba, 240, 160, preset)];
        assert.equal(a.cells, b.cells);
        assert.deepEqual(a.colors, b.colors);
        assert.deepEqual(paint(a, preset, 2).data, paint(b, preset, 2).data);
    }
});

test("#201 AC4 a black-to-white gradient maps to glyphs of rising ink coverage", () => {
    const frame = raster(
        image(960, 40, (x) => Array(3).fill((x * 255) / 959)),
        960,
        40,
        mono,
    );
    const { data, width } = paint(frame, mono, 1);
    const ink = Array.from({ length: frame.cols }, (_, c) => {
        let lit = 0;
        for (let y = 0; y < GLYPH.height; y++)
            for (let x = 0; x < GLYPH.width; x++)
                lit += data[(y * width + c * GLYPH.width + x) * 4] === mono.ink[0] ? 1 : 0;
        return lit;
    });
    const bands = Array.from({ length: 8 }, (_, b) =>
        ink.slice((b * frame.cols) / 8, ((b + 1) * frame.cols) / 8).reduce((s, v) => s + v, 0),
    );
    assert.equal(frame.cells[0], " ");
    bands.slice(1).forEach((band, i) => assert.ok(band > bands[i]!, `band ${i + 1}: ${bands}`));
});

test("#201 glow colours each cell by its brightness along the ramp", () => {
    const frame = raster(
        image(960, 40, (x) => Array(3).fill((x * 255) / 959)),
        960,
        40,
        glow,
    );
    const rgb = (c: number) => [...frame.colors!.subarray(c * 3, c * 3 + 3)];
    assert.deepEqual(rgb(0), [...glow.ramp![0]![1]]);
    assert.deepEqual(rgb(frame.cols - 1), [...glow.ramp!.at(-1)![1]]);
});

test("#201 AC4 in a two-frame clip a static region keeps its glyphs", () => {
    const next = noise(11);
    const base = image(240, 160, () => Array(3).fill(next() * 255));
    const shake = noise(13);
    const moved = image(240, 160, (x, y) =>
        x >= 120 && y >= 80
            ? [255, 255, 255]
            : Array(3).fill(base[(y * 240 + x) * 4]! + (shake() < 0.5 ? -1 : 1)),
    );
    for (const preset of [mono, glow, colour]) {
        const first = raster(base, 240, 160, preset);
        const second = raster(moved, 240, 160, preset, first);
        let changed = 0;
        for (let c = 0; c < first.cols * first.rows; c++) {
            const x = c % first.cols;
            const y = Math.floor(c / first.cols);
            if (x >= first.cols / 2 && y >= first.rows / 2)
                changed += first.cells[c] !== second.cells[c] ? 1 : 0;
            else if (x < first.cols / 2 - 1 || y < first.rows / 2 - 1)
                assert.equal(second.cells[c], first.cells[c], `cell ${c}`);
        }
        assert.ok(changed > 0);
    }
});

test("#201 AC4 the core imports nothing outside src/ascii", () => {
    const dir = new URL("../src/ascii/", import.meta.url);
    for (const name of readdirSync(dir).filter((n) => n.endsWith(".ts")))
        for (const [, path] of readFileSync(new URL(name, dir), "utf8").matchAll(/from "([^"]+)"/g))
            assert.match(path!, /^\.\/[\w-]+\.ts$/, `${name} imports ${path}`);
});

test("#201 a dark first GIF frame does not lock later frames into a solid block", () => {
    const dark = image(240, 160, () => [0, 0, 0]);
    const ramp = image(240, 160, (x) => Array(3).fill((x * 255) / 239));
    const after = raster(ramp, 240, 160, mono, raster(dark, 240, 160, mono));
    assert.ok(new Set(after.cells).size >= 8, after.cells.slice(0, after.cols));
});

function decode(file: string) {
    const bytes = readFileSync(file);
    const idat: Buffer[] = [];
    let palette = Buffer.alloc(0);
    let [width, height, type] = [0, 0, 0];
    for (let at = 8; at < bytes.length;) {
        const length = bytes.readUInt32BE(at);
        const kind = bytes.toString("latin1", at + 4, at + 8);
        const body = bytes.subarray(at + 8, at + 8 + length);
        if (kind === "IHDR")
            [width, height, type] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9]!];
        if (kind === "PLTE") palette = body;
        if (kind === "IDAT") idat.push(body);
        at += 12 + length;
    }
    const step = type === 3 ? 1 : 4;
    const raw = inflateSync(Buffer.concat(idat));
    const rows = Buffer.alloc(width * height * step);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (width * step + 1)]!;
        for (let x = 0; x < width * step; x++) {
            const a = x >= step ? rows[y * width * step + x - step]! : 0;
            const b = y ? rows[(y - 1) * width * step + x]! : 0;
            const c = x >= step && y ? rows[(y - 1) * width * step + x - step]! : 0;
            const p = a + b - c;
            const near =
                Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
                    ? a
                    : Math.abs(p - b) <= Math.abs(p - c)
                      ? b
                      : c;
            const v = raw[y * (width * step + 1) + 1 + x]!;
            rows[y * width * step + x] = (v + [0, a, b, (a + b) >> 1, near][filter]!) & 255;
        }
    }
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++)
        data.set(
            step === 1
                ? [...palette.subarray(rows[i]! * 3, rows[i]! * 3 + 3), 255]
                : rows.subarray(i * 4, i * 4 + 4),
            i * 4,
        );
    return { width, height, data };
}

const master = decode(`public${ASCII_MEMES.path}face-frog-happy-thumbs.png`);
const meme = (style: Preset, text: string) => {
    const frame = raster(master.data, master.width, master.height, style);
    const picture = caption(
        paint(frame, style, 1),
        text,
        ASCII_MEMES.templates.face,
        ASCII_MEMES.caption,
    );
    return stamp(picture, ASCII.logo);
};

test("#204 AC3 the same master, caption and style give identical bytes twice in all 14 styles", () => {
    const styles = Object.values(ASCII_STYLES);
    assert.equal(styles.length, 14);
    const hashes = styles.map((style) => {
        const [a, b] = [meme(style, "ZAŻÓŁĆ\nGĘŚLĄ JAŹŃ"), meme(style, "ZAŻÓŁĆ\nGĘŚLĄ JAŹŃ")];
        assert.deepEqual(a.data, b.data, style.name);
        return createHash("sha256").update(a.data).digest("hex");
    });
    assert.equal(new Set(hashes).size, 14);
});

test("#204 AC5 the core stamps the serio logo into the bottom-right corner and nowhere else", () => {
    const style = ASCII_STYLES.classic;
    const plain = paint(raster(master.data, master.width, master.height, style), style, 1);
    const before = plain.data.slice();
    const { width, height, data } = stamp(plain, ASCII.logo);
    const h = Math.round(width * ASCII.logo.height);
    let inside = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i] === before[i] && data[i + 1] === before[i + 1] && data[i + 2] === before[i + 2])
            continue;
        const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
        assert.ok(x > width - h * 5 && y > height - h * 2, `pixel ${x},${y}`);
        inside++;
    }
    assert.ok(inside > h * h, `${inside} logo pixels`);
});

test("#204 captions print Polish letters with their own glyphs and refuse characters the atlas lacks", () => {
    assert.ok(printable("ZAŻÓŁĆ GĘŚLĄ JAŹŃ\nzażółć gęślą jaźń 123?!"));
    assert.equal(printable("OK 😀"), false);
    assert.equal(printable("„CYTAT”"), false);
    const style = ASCII_STYLES.mono;
    assert.notDeepEqual(meme(style, "ŻÓŁW").data, meme(style, "ZOLW").data);
});

test("#204 ANSI, Teletext and Braille draw only their palette or the source colours on black", () => {
    const style = ASCII_STYLES.ansi;
    const { data } = paint(raster(master.data, master.width, master.height, style), style, 1);
    const allowed = new Set([...style.palette, style.background].map((c) => c.join()));
    for (let i = 0; i < data.length; i += 4)
        assert.ok(allowed.has(`${data[i]},${data[i + 1]},${data[i + 2]}`));
    for (const blocky of [ASCII_STYLES.teletext, ASCII_STYLES.braille]) {
        const frame = raster(master.data, master.width, master.height, blocky);
        assert.equal(frame.cells.trim(), "");
        assert.ok(frame.colors!.some((v) => v > 0));
    }
});

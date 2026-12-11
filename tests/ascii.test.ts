import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { GLYPH, paint, raster, type Preset } from "../src/ascii/index.ts";
import { ASCII } from "../src/lib/config.ts";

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

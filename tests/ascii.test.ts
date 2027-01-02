import assert from "node:assert/strict";
import { test } from "node:test";
import {
    caption,
    GLYPH,
    paint,
    printable,
    raster,
    stamp,
    type Preset,
} from "../src/ascii/index.ts";
import { ASCII, ASCII_MEMES, SIGN } from "../src/lib/config.ts";

const mono: Preset = ASCII.versions.asciiMono;
const glow: Preset = ASCII.versions.asciiGlow;

function image(width: number, height: number, pixel: (x: number, y: number) => number[]) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) rgba.set([...pixel(x, y), 255], (y * width + x) * 4);
    return rgba;
}

const noise = (seed: number) => () =>
    (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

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
    const first = raster(base, 240, 160, mono);
    const second = raster(moved, 240, 160, mono, first);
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
});

test("#201 a dark first GIF frame does not lock later frames into a solid block", () => {
    const dark = image(240, 160, () => [0, 0, 0]);
    const ramp = image(240, 160, (x) => Array(3).fill((x * 255) / 239));
    const after = raster(ramp, 240, 160, mono, raster(dark, 240, 160, mono));
    assert.ok(new Set(after.cells).size >= 8, after.cells.slice(0, after.cols));
});

const master = image(512, 512, () => [200, 200, 200]);
const meme = (style: Preset, text: string) => {
    const frame = raster(master, 512, 512, style);
    const picture = caption(
        paint(frame, style, 1),
        text,
        ASCII_MEMES.templates.face,
        ASCII_MEMES.caption,
    );
    return stamp(picture, ASCII.logo);
};

test("#204 AC5 the core stamps the serio logo into the bottom-right corner and nowhere else", () => {
    const style = ASCII.versions.asciiColour;
    const plain = paint(raster(master, 512, 512, style), style, 1);
    plain.data.fill(200);
    const before = plain.data.slice();
    const { width, height, data } = stamp(plain, ASCII.logo);
    const h = Math.round(Math.min(width, height) * ASCII.logo.height);
    const seen = { ink: 0, fill: 0, plate: 0 };
    let inside = 0;
    for (let i = 0; i < data.length; i += 4) {
        for (const name of ["ink", "fill", "plate"] as const)
            if (ASCII.logo[name].every((v, c) => v === data[i + c])) seen[name]++;
        if (data[i] === before[i] && data[i + 1] === before[i + 1] && data[i + 2] === before[i + 2])
            continue;
        const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
        assert.ok(x > width - h * 5 && y > height - h * 2, `pixel ${x},${y}`);
        inside++;
    }
    assert.ok(inside > h * h, `${inside} logo pixels`);
    assert.ok(seen.ink > h * h * 0.5 && seen.plate > h * h, JSON.stringify(seen));
    assert.ok(seen.fill > h * h * 0.05, JSON.stringify(seen));
});

test("#204 captions print Polish letters with their own glyphs and refuse characters the atlas lacks", () => {
    assert.ok(printable("ZAŻÓŁĆ GĘŚLĄ JAŹŃ\nzażółć gęślą jaźń 123?!"));
    assert.equal(printable("„CYTAT”"), false);
    const style = ASCII.versions.asciiMono;
    assert.notDeepEqual(meme(style, "ŻÓŁW").data, meme(style, "ZOLW").data);
});

test("New Year fireworks burst, fade and start again over an unchanged frame", () => {
    const { fireworks, ...still }: Preset = { ...ASCII.versions.asciiNewYear, cols: 64 };
    const { reach, rest, stepMs } = fireworks!;
    const frame = raster(
        image(128, 128, () => [0, 0, 0]),
        128,
        128,
        still,
    );
    const bare = paint(frame, still, 1).data;
    const lit = (step: number) => {
        const { data } = paint(frame, { ...still, fireworks }, 1, step * stepMs);
        const cells = new Set<string>();
        for (let i = 0; i < data.length; i += 4)
            if (data[i] !== bare[i]) {
                const [x, y] = [(i / 4) % (64 * GLYPH.width), Math.floor(i / 4 / 64 / GLYPH.width)];
                cells.add(`${Math.floor(x / GLYPH.width)},${Math.floor(y / GLYPH.height)}`);
            }
        return cells;
    };
    const cycle = Array.from({ length: reach + rest }, (_, step) => lit(step));
    assert.ok(cycle[0]!.size > 0);
    assert.notDeepEqual(cycle[1], cycle[0]);
    assert.deepEqual(lit(reach + rest), cycle[0]);
    const all = frame.cols * frame.rows;
    for (const cells of cycle) assert.ok(cells.size < all / 8);
});

test("a dark scene after a bright one gets its own brightness, and a steady scene keeps it", () => {
    const scene = (top: number, previous?: ReturnType<typeof raster>) => {
        const rgba = image(128, 128, (x) => Array.from({ length: 3 }, () => (x * top) / 127));
        return raster(rgba, 128, 128, { ...mono, cols: 32 }, previous);
    };
    const dark = scene(160, scene(255));
    assert.deepEqual(dark.range, scene(160).range);
    assert.deepEqual(scene(160, dark).range, dark.range);
    const eased = scene(170, dark).range[1];
    assert.ok(eased > dark.range[1] && eased < scene(170).range[1]);
    const tops: number[] = [];
    for (let top = 250, last = scene(255); top > 60; top -= 10)
        tops.push((last = scene(top, last)).range[1]);
    let bright = scene(60);
    for (let top = 80; top <= 240; top += 20) bright = scene(top, bright);
    assert.ok(scene(240).range[1] - bright.range[1] <= mono.cut, "a fade-in is not washed out");
    const steps = tops.slice(1).map((v, i) => Math.abs(v - tops[i]!));
    assert.ok(Math.max(...steps) <= 10, `a fade has no jump: ${steps}`);
});

test("a tile lays the tone of a cell behind its character and leaves the character as it was", () => {
    const frame = raster(
        image(480, 340, (x) => Array(3).fill((x * 255) / 479)),
        480,
        340,
        mono,
    );
    const [low, high] = SIGN.tile;
    const tile = [low, high].map((v, i) => [i, [v, v, v]] as const);
    const plain = paint(frame, mono, 1);
    const { data } = paint(frame, { ...mono, tile }, 1);
    for (let i = 0; i < data.length; i += 4) {
        const x = (i / 4) % plain.width;
        const y = Math.floor(i / 4 / plain.width);
        const c = Math.floor(y / GLYPH.height) * frame.cols + Math.floor(x / GLYPH.width);
        const sum = [...frame.keys[c]!.toString(16)].reduce((s, h) => s + parseInt(h, 16), 0);
        const back = Math.round(low + (sum / 120) * (high - low));
        const lit = plain.data[i] === mono.ink[0];
        if (data[i] !== (lit ? mono.ink[0] : back)) assert.fail(`pixel ${x} ${y}`);
    }
});

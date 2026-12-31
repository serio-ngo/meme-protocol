import { ATLAS } from "./atlas.ts";
import { logoHeight, type Logo } from "./logo.ts";

export type Rgb = readonly [number, number, number];

export type Preset = {
    cols: number;
    colour: boolean;
    contrast: number;
    density: number;
    clip: number;
    span: number;
    shift: number;
    still: number;
    ease: number;
    cut: number;
    lift: number;
    ink: Rgb;
    background: Rgb;
    ramp?: readonly (readonly [number, Rgb])[];
    glow?: readonly (readonly [number, number])[];
    invert?: boolean;
    fireworks?: {
        inks: readonly Rgb[];
        glyphs: string;
        gap: number;
        rays: number;
        reach: number;
        rest: number;
        stepMs: number;
        under: number;
    };
};

export type Picture = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };
export type Slot = readonly [number, number, number, number, number];
export type Lettering = { size: number; line: number; ink: Rgb; edge: Rgb };

export type Frame = {
    cols: number;
    rows: number;
    cells: string;
    colors?: Uint8Array;
    keys: Uint32Array;
    range: readonly [number, number];
    seen: readonly [number, number];
};

export const GLYPH = { width: ATLAS.width, height: ATLAS.height } as const;

const hex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));
const BITS = hex(ATLAS.bits);
const LETTERS = hex(ATLAS.letterBits);
const [LOGO, FILL] = [ATLAS.logo.alpha, ATLAS.logo.fill].map((map) =>
    Uint8Array.from(map, (h) => parseInt(h, 16)),
) as [Uint8Array, Uint8Array];
const SHAPES = hex(ATLAS.shapes);
const LINEAR = (() => {
    const view = new DataView(hex(ATLAS.linear).buffer);
    return Uint16Array.from({ length: 256 }, (_, i) => view.getUint16(i * 2, true));
})();
const SRGB = (() => {
    const table = new Uint8Array(4096);
    for (let l = 0, v = 0; l < 4096; l++) {
        while (v < 255 && (LINEAR[v]! + LINEAR[v + 1]!) / 2 <= l * 16) v++;
        table[l] = v;
    }
    return table;
})();
const RX = ATLAS.regionsX;
const RY = ATLAS.regionsY;
const REGIONS = RX * RY;
const GLYPHS = ATLAS.chars.length;
const FIRST = ATLAS.chars.charCodeAt(0);
const nearest = new Map<number, number>();
const REACH =
    (Math.max(
        ...Array.from({ length: GLYPHS }, (_, g) =>
            SHAPES.subarray(g * REGIONS, (g + 1) * REGIONS).reduce((s, v) => s + v, 0),
        ),
    ) *
        17) /
    (REGIONS * 255);

const srgb = (linear: number) => SRGB[Math.min(4095, Math.floor(linear / 16))]!;

function spans(size: number, parts: number) {
    return Array.from({ length: parts }, (_, i) => {
        const a = (i * size) / parts;
        const b = ((i + 1) * size) / parts;
        const out: [number, number][] = [];
        for (let p = Math.floor(a); p < Math.ceil(b); p++)
            out.push([p, (Math.min(b, p + 1) - Math.max(a, p)) / (b - a)]);
        return out;
    });
}

function sample(
    rgba: ArrayLike<number>,
    width: number,
    height: number,
    sx: number,
    sy: number,
    colour: boolean,
) {
    const channels = colour ? 4 : 1;
    const xs = spans(width, sx);
    const ys = spans(height, sy);
    const across = new Float64Array(height * sx * channels);
    const pixel = new Float64Array(4);
    for (let y = 0; y < height; y++)
        for (let x = 0; x < sx; x++)
            for (const [p, w] of xs[x]!) {
                const at = (y * width + p) * 4;
                const a = rgba[at + 3]! / 255;
                const r = LINEAR[rgba[at]!]! * a;
                const g = LINEAR[rgba[at + 1]!]! * a;
                const b = LINEAR[rgba[at + 2]!]! * a;
                pixel[0] = (r * 2126 + g * 7152 + b * 722) / 10000;
                pixel[1] = r;
                pixel[2] = g;
                pixel[3] = b;
                const to = (y * sx + x) * channels;
                for (let c = 0; c < channels; c++) across[to + c]! += pixel[c]! * w;
            }
    const grid = new Float64Array(sy * sx * channels);
    for (let y = 0; y < sy; y++)
        for (const [p, w] of ys[y]!)
            for (let i = 0; i < sx * channels; i++)
                grid[y * sx * channels + i]! += across[p * sx * channels + i]! * w;
    return grid;
}

function levels(light: Uint8Array, clip: number) {
    const count = new Array<number>(256).fill(0);
    for (const v of light) count[v]!++;
    const cut = Math.floor((light.length * clip) / 100);
    let low = 0;
    for (let seen = count[0]!; seen <= cut && low < 254; seen += count[++low]!);
    let high = 255;
    for (let seen = count[255]!; seen <= cut && high > low + 1; seen += count[--high]!);
    return [low, high] as const;
}

function follow(now: Frame["range"], { ease, cut }: Preset, previous?: Frame): Frame["range"] {
    if (!previous || now.some((v, i) => Math.abs(v - previous.seen[i]!) > cut)) return now;
    const [low, high] = now.map((v, i) => {
        const eased = previous.range[i]! + (v - previous.range[i]!) * ease;
        return Math.min(v + cut, Math.max(v - cut, eased));
    });
    return [low!, high!];
}

function match(levels: number[], density: number) {
    let key = 0;
    for (const q of levels) key = key * 16 + q;
    const cached = key * 256 + density;
    let best = nearest.get(cached);
    if (best !== undefined) return { key, glyph: best };
    let low = Infinity;
    best = 0;
    for (let g = 0; g < GLYPHS; g++) {
        let distance = 0;
        let mean = 0;
        for (let i = 0; i < REGIONS; i++) {
            const d = levels[i]! * REACH - SHAPES[g * REGIONS + i]!;
            distance += d * d;
            mean += d;
        }
        distance += (density * mean * mean) / REGIONS;
        if (distance < low) [low, best] = [distance, g];
    }
    nearest.set(cached, best);
    return { key, glyph: best };
}

const steady = (key: number, before: number, still: number) => {
    for (let i = 0; i < REGIONS; i++, key = Math.floor(key / 16), before = Math.floor(before / 16))
        if (Math.abs((key % 16) - (before % 16)) > still) return false;
    return true;
};

function tone(rgba: ArrayLike<number>, { invert }: Preset) {
    if (!invert) return rgba;
    const out = Uint8ClampedArray.from(rgba);
    for (let i = 0; i < out.length; i++) if (i % 4 !== 3) out[i] = 255 - out[i]!;
    return out;
}

export const gridRows = (cols: number, width: number, height: number) =>
    Math.max(1, Math.round((cols * height * GLYPH.width) / (width * GLYPH.height)));

export function raster(
    source: ArrayLike<number>,
    width: number,
    height: number,
    preset: Preset,
    previous?: Frame,
): Frame {
    const rgba = tone(source, preset);
    const cols = preset.cols;
    const rows = gridRows(cols, width, height);
    const sx = cols * RX;
    const sy = rows * RY;
    const channels = preset.colour ? 4 : 1;
    const grid = sample(rgba, width, height, sx, sy, preset.colour);
    const light = Uint8Array.from({ length: sx * sy }, (_, i) => srgb(grid[i * channels]!));
    const seen = levels(light, preset.clip);
    const range = follow(seen, preset, previous);
    const low = Math.max(0, Math.min(range[0], Math.ceil((range[0] + range[1] - preset.span) / 2)));
    const high = Math.min(255, Math.max(range[1], low + preset.span));
    for (let i = 0; i < light.length; i++)
        light[i] = Math.min(255, Math.max(0, Math.round(((light[i]! - low) * 255) / (high - low))));
    const at = (x: number, y: number) =>
        x < 0 || y < 0 || x >= sx || y >= sy ? 0 : light[y * sx + x]!;
    const same = previous?.cols === cols && previous.rows === rows ? previous : undefined;
    const cells: string[] = [];
    const keys = new Uint32Array(cols * rows);
    const colors = preset.colour || preset.ramp ? new Uint8Array(cols * rows * 3) : undefined;
    for (let cy = 0, c = 0; cy < rows; cy++)
        for (let cx = 0; cx < cols; cx++, c++) {
            let top = 0;
            for (let i = 0; i < REGIONS; i++)
                top = Math.max(top, at(cx * RX + (i % RX), cy * RY + Math.floor(i / RX)));
            const levels = Array.from({ length: REGIONS }, (_, i) => {
                const rx = i % RX;
                const ry = Math.floor(i / RX);
                const x = cx * RX + rx;
                const y = cy * RY + ry;
                const edge = Math.max(
                    rx === 0 ? at(x - 1, y) : rx === RX - 1 ? at(x + 1, y) : 0,
                    ry === 0 ? at(x, y - 1) : ry === RY - 1 ? at(x, y + 1) : 0,
                );
                const peak = Math.max(top, edge);
                const v = at(x, y);
                const out = peak ? v - preset.contrast * (v - (v * v) / peak) : 0;
                return Math.floor((out * 15 + 127.5) / 255);
            });
            let { key, glyph } = match(levels, preset.density);
            if (same && steady(key, same.keys[c]!, preset.still)) {
                key = same.keys[c]!;
                glyph = same.cells.charCodeAt(c) - FIRST;
            }
            if (colors) {
                const next = preset.ramp
                    ? shade(preset.ramp, key)
                    : tint(grid, sx, cx, cy, glyph, preset.lift);
                const before = same?.colors?.subarray(c * 3, c * 3 + 3);
                const near = before?.every((v, i) => Math.abs(v - next[i]!) <= preset.shift);
                colors.set(near && before ? before : next, c * 3);
            }
            keys[c] = key;
            cells.push(ATLAS.chars[glyph]!);
        }
    return { cols, rows, cells: cells.join(""), colors, keys, range, seen };
}

function tint(grid: Float64Array, sx: number, cx: number, cy: number, glyph: number, lift: number) {
    const sum = [0, 0, 0];
    let total = 0;
    for (let pass = 0; pass < 2 && !total; pass++)
        for (let i = 0; i < REGIONS; i++) {
            const w = pass ? 1 : SHAPES[glyph * REGIONS + i]!;
            const at = ((cy * RY + Math.floor(i / RX)) * sx + cx * RX + (i % RX)) * 4;
            for (let c = 0; c < 3; c++) sum[c]! += grid[at + 1 + c]! * w;
            total += w;
        }
    const rgb = sum.map((s) => srgb(s / total));
    const top = Math.max(...rgb);
    const gain = top && top < lift ? lift / top : 1;
    return rgb.map((v) => Math.min(255, Math.round(v * gain)));
}

function brightness(key: number) {
    let t = 0;
    for (let i = 0; i < REGIONS; i++, key = Math.floor(key / 16)) t += key % 16;
    return t / (REGIONS * 15);
}

function shade(ramp: NonNullable<Preset["ramp"]>, key: number) {
    const t = brightness(key);
    let i = 1;
    while (i < ramp.length - 1 && t > ramp[i]![0]) i++;
    const [a, from] = ramp[i - 1]!;
    const [b, to] = ramp[i]!;
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return from.map((v, c) => Math.round(v + (to[c]! - v) * k));
}

function spark({ fireworks }: Preset, col: number, row: number, ms: number, key: number) {
    if (!fireworks || brightness(key) > fireworks.under) return;
    const { inks, glyphs, gap, rays, reach, rest, stepMs } = fireworks;
    const aspect = GLYPH.height / GLYPH.width;
    const [bx, by] = [Math.floor(col / gap), Math.floor((row * aspect) / gap)];
    const seed = Math.floor(Math.abs(Math.sin(bx * 12.9898 + by * 78.233 + 1)) * 43758.5453);
    const x = (col - (bx + 0.5) * gap) / aspect + (seed % 3) - 1;
    const y = row - ((by + 0.5) * gap) / aspect + ((seed >> 2) % 3) - 1;
    const far = Math.hypot(x, y);
    const step = (2 * Math.PI) / rays;
    const angle = Math.atan2(y, x);
    const off = Math.abs(angle - Math.round(angle / step) * step) * far;
    const age = (Math.floor(ms / stepMs) + seed) % (reach + rest);
    const glyph = glyphs.charCodeAt(age - Math.round(far));
    if (far > reach || off > 0.5 || !glyph) return;
    return { glyph: glyph - FIRST, ink: inks[seed % inks.length]! };
}

export function paint(frame: Frame, preset: Preset, scale: number, ms = 0): Picture {
    const gw = GLYPH.width * scale;
    const gh = GLYPH.height * scale;
    const width = frame.cols * gw;
    const height = frame.rows * gh;
    const data = new Uint8ClampedArray(width * height * 4);
    data.set([...preset.background, 255]);
    for (let n = 4; n < data.length; n *= 2) data.copyWithin(n, 0, Math.min(n, data.length - n));
    for (let c = 0; c < frame.cols * frame.rows; c++) {
        const [col, row] = [c % frame.cols, Math.floor(c / frame.cols)];
        const { glyph, ink } = spark(preset, col, row, ms, frame.keys[c]!) ?? {
            glyph: frame.cells.charCodeAt(c) - FIRST,
            ink: frame.colors?.subarray(c * 3, c * 3 + 3) ?? preset.ink,
        };
        const left = col * gw;
        const top = row * gh;
        for (let y = 0; y < GLYPH.height; y++) {
            const bits = BITS[glyph * GLYPH.height + y]!;
            for (let x = 0; bits && x < GLYPH.width; x++)
                if ((bits >> (GLYPH.width - 1 - x)) & 1)
                    for (let dy = 0; dy < scale; dy++) {
                        const at = ((top + y * scale + dy) * width + left + x * scale) * 4;
                        for (let dx = 0; dx < scale; dx++) data.set(ink, at + dx * 4);
                    }
        }
    }
    return { width, height, data };
}

const glyphRows = (ch: string) => {
    const own = ATLAS.chars.indexOf(ch);
    if (own >= 0) return BITS.subarray(own * GLYPH.height, (own + 1) * GLYPH.height);
    const letter = ATLAS.letters.indexOf(ch);
    return letter >= 0
        ? LETTERS.subarray(letter * GLYPH.height, (letter + 1) * GLYPH.height)
        : undefined;
};

export const printable = (text: string) => [...text].every((ch) => ch === "\n" || !!glyphRows(ch));

function wrap(text: string, max: number) {
    const lines: string[] = [];
    for (const word of text.split(" ").filter(Boolean)) {
        const last = lines.at(-1);
        if (last !== undefined && last.length + 1 + word.length <= max)
            lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
    }
    return lines;
}

function letter(picture: Picture, text: string, slot: Slot, style: Lettering) {
    const { width, height, data } = picture;
    const [bx, by, bw, bh, align] = slot.map((v, i) => (i < 4 ? v * (i % 2 ? height : width) : v));
    const top = Math.max(1, Math.round(width * style.size));
    for (let p = top; p >= 1; p--) {
        const lines = wrap(text, Math.floor(bw! / (GLYPH.width * p)));
        const lh = Math.round(GLYPH.height * p * style.line);
        const tall = lines.length * lh;
        if (lines.some((l) => l.length * GLYPH.width * p > bw!) || (tall > bh! && p > 1)) continue;
        const y0 = Math.round(by! + ((bh! - tall) * (align! + 1)) / 2);
        for (const [ink, grow] of [
            [style.edge, p],
            [style.ink, 0],
        ] as const)
            lines.forEach((line, row) => {
                const x0 = Math.round(bx! + (bw! - line.length * GLYPH.width * p) / 2);
                [...line].forEach((ch, k) => {
                    const rows = glyphRows(ch);
                    for (let gy = 0; rows && gy < GLYPH.height; gy++)
                        for (let gx = 0; gx < GLYPH.width; gx++) {
                            if (!((rows[gy]! >> (GLYPH.width - 1 - gx)) & 1)) continue;
                            const px = x0 + (k * GLYPH.width + gx) * p;
                            const py = y0 + row * lh + gy * p;
                            for (let y = py - grow; y < py + p + grow; y++)
                                for (let x = px - grow; x < px + p + grow; x++)
                                    if (x >= 0 && y >= 0 && x < width && y < height)
                                        data.set(ink, (y * width + x) * 4);
                        }
                });
            });
        return;
    }
}

export function caption(picture: Picture, text: string, slots: readonly Slot[], style: Lettering) {
    const lines = text.split("\n").filter((l) => l.trim());
    lines.forEach((line, i) => {
        const slot = slots[lines.length === 1 ? slots.length - 1 : i];
        if (slot) letter(picture, line.trim(), slot, style);
    });
    return picture;
}

export function stamp(picture: Picture, logo: Logo) {
    const { width, height, data } = picture;
    const { width: lw, height: lh } = ATLAS.logo;
    const h = logoHeight(width, height, logo);
    const w = Math.round((h * lw) / lh);
    const pad = Math.round(h * logo.pad);
    const left = width - w - pad;
    const top = height - h - pad;
    const radius = h * logo.radius;
    const corner = (x: number, y: number) => {
        const dx = left - pad + radius - x - 0.5;
        const dy = top - pad + radius - y - 0.5;
        return dx > 0 && dy > 0 ? Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(dx, dy))) : 1;
    };
    const read = (map: Uint8Array, x: number, y: number) =>
        map[Math.min(lh - 1, Math.max(0, y)) * lw + Math.min(lw - 1, Math.max(0, x))]! / 15;
    const smooth = (map: Uint8Array, x: number, y: number) => {
        const fx = ((x + 0.5) * lw) / w - 0.5;
        const fy = ((y + 0.5) * lh) / h - 0.5;
        const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
        const [tx, ty] = [fx - ix, fy - iy];
        return (
            (read(map, ix, iy) * (1 - tx) + read(map, ix + 1, iy) * tx) * (1 - ty) +
            (read(map, ix, iy + 1) * (1 - tx) + read(map, ix + 1, iy + 1) * tx) * ty
        );
    };
    for (let y = Math.max(0, top - pad); y < height; y++)
        for (let x = Math.max(0, left - pad); x < width; x++) {
            const on = x >= left && x < left + w && y >= top && y < top + h;
            const alpha = on ? smooth(LOGO, x - left, y - top) : 0;
            const fill = on ? smooth(FILL, x - left, y - top) : 0;
            const plate = corner(x, y);
            for (let c = 0; c < 3; c++) {
                const at = (y * width + x) * 4 + c;
                const mark = logo.ink[c]! * (1 - fill) + logo.fill[c]! * fill;
                const back = data[at]! * (1 - plate) + logo.plate[c]! * plate;
                data[at] = back * (1 - alpha) + mark * alpha;
            }
        }
    return picture;
}

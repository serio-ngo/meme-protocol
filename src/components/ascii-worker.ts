import { applyPalette, GIFEncoder, quantize } from "gifenc";
import {
    caption as letter,
    GLYPH,
    gridRows,
    paint,
    raster,
    stamp,
    type Frame,
    type Preset,
    type Slot,
} from "../ascii/index.ts";
import { logoStrip } from "../ascii/logo.ts";
import { ASCII, ASCII_MEMES, GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";
import { drawCaption } from "./caption-draw.ts";
import { decoded, surface, type Send, type Source } from "./gif-frames.ts";

type Part = { bytes?: ArrayBuffer; type?: string; caption: string };
export type Decoded = { frames: ImageBitmap[]; delays: number[]; repeat: number };
type Job = {
    bytes: ArrayBuffer;
    type: string;
    caption: string;
    lang: string;
    preset: Preset;
    slots?: readonly Slot[];
    animated?: boolean;
    video?: boolean;
    source?: Decoded;
    clip?: Clip;
    square?: boolean;
    join?: Part & { place: number };
};
type Label = readonly [string, readonly Slot[]];
export type Clip = { frames: { frame: Frame; delay: number }[]; repeat: number };

function keep(job: Job, send: Send, clip: Clip, frames: ImageBitmap[]) {
    const images = job.source ? undefined : frames;
    send({ clip, images }, images);
}

function fit({ cols, rows }: { cols: number; rows: number }) {
    let scale = Math.max(
        1,
        Math.min(ASCII.scale, Math.floor(ASCII.maxWidth / (cols * GLYPH.width))),
    );
    const area = cols * GLYPH.width * rows * GLYPH.height;
    while (scale > 1 && area * scale * scale > ASCII.maxPixels) scale--;
    if (area > ASCII.maxPixels) throw new Error("pixels");
    return scale;
}

const room = (w: number, h: number, { cols }: Preset) => fit({ cols, rows: gridRows(cols, w, h) });

function context(w: number, h: number) {
    const context = surface(w, h).getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("canvas");
    return context;
}

function glower(w: number, h: number, { glow }: Preset, scale: number) {
    const copy = glow && surface(w, h).getContext("2d");
    const small = glow && surface(w / 2, h / 2).getContext("2d");
    return (out: OffscreenCanvasRenderingContext2D) => {
        if (!copy || !small) return;
        const native = "filter" in (out as object);
        copy.drawImage(out.canvas, 0, 0);
        out.save();
        out.globalCompositeOperation = "lighter";
        for (const [blur, alpha] of glow) {
            out.globalAlpha = alpha;
            if (native) {
                out.filter = `blur(${blur * scale}px)`;
                out.drawImage(copy.canvas, 0, 0);
                continue;
            }
            small.drawImage(copy.canvas, 0, 0, w / 2, h / 2);
            let k = 2;
            for (; k < blur * scale; k *= 2)
                small.drawImage(
                    small.canvas,
                    ...([0, 0, w / k, h / k] as const),
                    ...([0, 0, w / k / 2, h / k / 2] as const),
                );
            out.drawImage(small.canvas, 0, 0, w / k, h / k, 0, 0, w, h);
        }
        out.restore();
    };
}

function finish(
    out: OffscreenCanvasRenderingContext2D,
    { caption, lang, slots }: Job,
    labels: readonly Label[] = slots ? [[caption, slots]] : [],
) {
    const { width, height } = out.canvas;
    const picture = { width, height, data: out.getImageData(0, 0, width, height).data };
    for (const [text, where] of labels)
        if (text) letter(picture, text.toLocaleUpperCase(lang), where, ASCII_MEMES.caption);
    stamp(picture, ASCII.logo);
    out.putImageData(new ImageData(picture.data, width, height), 0, 0);
    return picture.data;
}

async function png(frame: Frame, job: Job, scale: number, labels?: readonly Label[]) {
    const { width, height, data } = paint(frame, job.preset, scale);
    const out = context(width, height);
    out.putImageData(new ImageData(data, width, height), 0, 0);
    glower(width, height, job.preset, scale)(out);
    finish(out, job, labels);
    const canvas = out.canvas as OffscreenCanvas | HTMLCanvasElement;
    return "toBlob" in canvas
        ? new Promise<Blob>((ok, fail) =>
              canvas.toBlob((b) => (b ? ok(b) : fail(new Error("canvas")))),
          )
        : canvas.convertToBlob({ type: "image/png" });
}

function edge(data: Uint8ClampedArray, w: number, h: number) {
    const ring: number[] = [];
    for (let x = 0; x < w; x++) ring.push(x, (h - 1) * w + x);
    for (let y = 1; y < h - 1; y++) ring.push(y * w, y * w + w - 1);
    const at = (i: number, c: number) => data[i * 4 + c] ?? 0;
    const tag = (i: number) => ((at(i, 0) >> 4) << 8) | ((at(i, 1) >> 4) << 4) | (at(i, 2) >> 4);
    const seen = new Map<number, number>();
    for (const i of ring) seen.set(tag(i), (seen.get(tag(i)) ?? 0) + 1);
    const top = [...seen].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const hits = ring.filter((i) => tag(i) === top);
    return [0, 1, 2].map((c) => hits.reduce((t, i) => t + at(i, c), 0) / hits.length);
}

function tile(
    out: OffscreenCanvasRenderingContext2D,
    image: ImageBitmap,
    x: number,
    y: number,
    night: boolean,
) {
    const { square: side, zoom, light, luma } = ASCII_MEMES;
    const { width: w, height: h } = image;
    const probe = context(w, h);
    probe.fillStyle = "#fff";
    probe.fillRect(0, 0, w, h);
    probe.drawImage(image, 0, 0);
    const back = edge(probe.getImageData(0, 0, w, h).data, w, h);
    const dark = back.reduce((sum, v, c) => sum + v * (luma[c] ?? 0), 0) <= light;
    const k = (side * zoom) / Math.max(w, h);
    out.fillStyle = `rgb(${back.join(",")})`;
    out.fillRect(x, y, side, side);
    out.drawImage(probe.canvas, x + (side - w * k) / 2, y + (side - h * k) / 2, w * k, h * k);
    if (!dark && !night) return;
    const flip = (value: number) => (dark ? value : 255 - value);
    const pixels = out.getImageData(x, y, side, side);
    pixels.data.forEach((value, i) => {
        const base = back[i % 4];
        if (base === undefined) return;
        const floor = flip(base);
        pixels.data[i] = ((flip(value) - floor) * 255) / (255 - floor || 1);
    });
    out.putImageData(pixels, x, y);
}

async function modules(job: Job, send: Send) {
    const side = ASCII_MEMES.square;
    const parts: Part[] = [job, ...(job.join ? [job.join] : [])];
    const place = job.join?.place ?? 0;
    const across = place % 2 === 0;
    const n = parts.length;
    let frame = job.clip?.frames[0]?.frame;
    if (!frame) {
        const images =
            job.source?.frames ??
            (await Promise.all(
                parts.map(({ bytes, type }) =>
                    createImageBitmap(new Blob([bytes as ArrayBuffer], { type })),
                ),
            ));
        const [w, h] = across ? [side * n, side] : [side, side * n];
        const out = context(w, h);
        for (const [k, image] of (place > 1 ? [...images].reverse() : images).entries())
            tile(out, image, across ? k * side : 0, across ? 0 : k * side, !!job.preset.fireworks);
        const cols = job.preset.cols * (across ? n : 1);
        frame = raster(out.getImageData(0, 0, w, h).data, w, h, { ...job.preset, cols });
        keep(job, send, { frames: [{ frame, delay: 0 }], repeat: 0 }, images);
    }
    if (place > 1) parts.reverse();
    const labels = parts.map(
        (part, k) =>
            [
                part.caption,
                ASCII_MEMES.templates.module.map(([x, y, sw, sh, align]) =>
                    across
                        ? ([(k + x) / n, y, sw / n, sh, align] as const)
                        : ([x, (k + y) / n, sw, sh / n, align] as const),
                ),
            ] as const,
    );
    send({ blob: await png(frame, job, fit(frame), labels) });
}

async function still(job: Job, send: Send) {
    let frame = job.clip?.frames[0]?.frame;
    if (!frame) {
        const bitmap =
            job.source?.frames[0] ??
            (await createImageBitmap(new Blob([job.bytes], { type: job.type }), {
                colorSpaceConversion: "none",
            }));
        const { width, height } = bitmap;
        room(width, height, job.preset);
        const source = context(width, height);
        source.drawImage(bitmap, 0, 0);
        frame = raster(source.getImageData(0, 0, width, height).data, width, height, job.preset);
        keep(job, send, { frames: [{ frame, delay: 0 }], repeat: 0 }, [bitmap]);
    }
    send({ blob: await png(frame, job, fit(frame)) });
}

async function* bitmaps({ frames, delays, repeat }: Decoded) {
    yield [frames.length, repeat];
    for (const [i, image] of frames.entries())
        yield { image, width: image.width, height: image.height, delay: delays[i] } as Source;
}

async function decode(job: Job, send: Send): Promise<Clip> {
    const shot = job.video && job.source?.frames[0];
    const preset = shot ? { ...job.preset, cols: clipCols(shot, job.preset) } : job.preset;
    const sources = job.source ? bitmaps(job.source) : decoded(job);
    const [total, repeat] = (await sources.next()).value as number[];
    const frames: Clip["frames"] = [];
    const images: ImageBitmap[] = [];
    let source: OffscreenCanvasRenderingContext2D | undefined;
    let pixels = 0;
    for await (const item of sources) {
        const { image, width: w, height: h, delay } = item as Source;
        const full = !job.video && gifCeiling({ pixels: (pixels += w * h) });
        if (full) throw new Error(full);
        room(w, h, preset);
        const copy = job.source ? (image as ImageBitmap) : await createImageBitmap(image);
        images.push(copy);
        source ??= context(w, h);
        source.clearRect(0, 0, w, h);
        source.drawImage(copy, 0, 0, w, h);
        const data = source.getImageData(0, 0, w, h).data;
        const frame = raster(data, w, h, preset, frames.at(-1)?.frame);
        frames.push({ frame, delay });
        if (frames.length === 1 && (!job.slots || total === 1))
            send({ first: await png(frame, job, fit(frame)) });
        await send({});
    }
    const clip = { frames, repeat: repeat ?? 0 };
    keep(job, send, clip, images);
    return clip;
}

function shades(
    seen: Uint8ClampedArray,
    frames: Clip["frames"],
    { background, ink, fireworks }: Preset,
    colours: number,
) {
    const tints = frames.flatMap(({ frame }) => (frame.colors ? [frame.colors] : []));
    const inks = [background, ink, ...(fireworks?.inks ?? [])];
    const cells = tints.reduce((n, t) => n + t.length / 3, inks.length);
    const sample = new Uint8Array(seen.length + cells * 4);
    sample.set(seen);
    let at = seen.length;
    for (const rgb of [...inks, ...tints])
        for (let i = 0; i < rgb.length; i += 3, at += 4)
            sample.set([...rgb.slice(i, i + 3), 255], at);
    return quantize(sample, colours, { format: "rgb565" });
}

async function encode(
    { frames, repeat }: Clip,
    job: Job,
    scale: number,
    colours: number,
    send: Send,
) {
    const { caption, lang, preset, slots } = job;
    const [start] = frames;
    if (!start) throw new Error("frames");
    const first = paint(start.frame, preset, scale);
    const { width: w, height: h } = first;
    const out = context(w, h);
    const overlay = surface(w, h);
    const layer = overlay.getContext("2d");
    if (!layer) throw new Error("canvas");
    const impact = caption && !slots;
    if (impact) drawCaption(layer, caption, w, h, lang, logoStrip(w, h, ASCII.logo));
    const glow = glower(w, h, preset, scale);
    const compose = (data: Uint8ClampedArray<ArrayBuffer>) => {
        out.putImageData(new ImageData(data, w, h), 0, 0);
        glow(out);
        if (impact) out.drawImage(overlay, 0, 0);
        return finish(out, job);
    };
    const seen = compose(first.data);
    const palette = shades(seen, frames, preset, colours - 1);
    const clear = palette.length;
    const gif = GIFEncoder();
    const sizes: number[] = [];
    let before: Uint8Array | undefined;
    let ms = 0;
    for (const [i, { frame, delay }] of frames.entries()) {
        const data = i ? compose(paint(frame, preset, scale, ms).data) : seen;
        ms += delay;
        const index = applyPalette(data, palette, "rgb565");
        const changed = index.map((v, p) => (v === before?.[p] ? clear : v));
        before = index;
        gif.writeFrame(changed, w, h, {
            palette: i ? undefined : [...palette, [0, 0, 0]],
            delay,
            repeat,
            transparent: true,
            transparentIndex: clear,
            dispose: 1,
        });
        sizes.push(gif.bytesView().length);
        await send({});
    }
    gif.finish();
    return { bytes: gif.bytes(), sizes };
}

async function weigh(clip: Clip, job: Job, scale: number, colours: number, send: Send) {
    const { length } = clip.frames;
    const { probes } = ASCII;
    if (length <= probes * 2) return 0;
    const frames = Array.from({ length: probes }, (_, i) => {
        const at = Math.floor(((i + 0.5) * (length - 1)) / probes);
        return clip.frames.slice(at, at + 2);
    }).flat();
    const { sizes } = await encode({ ...clip, frames }, job, scale, colours, send);
    const steps = sizes.map((size, i) => (i % 2 ? size - (sizes[i - 1] ?? 0) : 0));
    return (sizes[0] ?? 0) + (steps.reduce((sum, step) => sum + step, 0) * (length - 1)) / probes;
}

const thinned = (frames: Clip["frames"], share: number) =>
    frames.reduce<Clip["frames"]>((kept, { frame, delay }, i) => {
        const last = kept.at(-1);
        if (last && kept.length > i * share) last.delay += delay;
        else kept.push({ frame, delay });
        return kept;
    }, []);

const clipCols = ({ width, height }: ImageBitmap, { cols }: Preset) => {
    const cells = (ASCII_MEMES.upload.cells * width * GLYPH.height) / (height * GLYPH.width);
    return Math.max(1, Math.min(cols, Math.round(Math.sqrt(cells))));
};

async function animated(job: Job, send: Send) {
    let clip = job.clip ?? (await decode(job, send));
    const [only] = clip.frames;
    if (only && clip.frames.length === 1 && !job.video && job.type !== GIF_MIME)
        return send({ blob: await png(only.frame, job, fit(only.frame)) });
    const long = clip.frames.length > GIF_EXPORT.frames;
    let scale = long ? 1 : fit(clip.frames[0]?.frame ?? { cols: 1, rows: 1 });
    let tone = 0;
    const limit = (job.video ? ASCII_MEMES.upload : GIF_EXPORT).outputBytes;
    for (;;) {
        const colours = ASCII.colours[tone] ?? 0;
        let size = await weigh(clip, job, scale, colours, send);
        if (size <= limit) {
            const { bytes } = await encode(clip, job, scale, colours, send);
            size = bytes.length;
            if (size <= limit || clip.frames.length === 1)
                return send({ blob: new Blob([bytes.buffer as ArrayBuffer], { type: GIF_MIME }) });
        }
        if (scale > 1) scale--;
        else if (tone < ASCII.colours.length - 1) tone++;
        else clip = { ...clip, frames: thinned(clip.frames, (limit / size) * ASCII.margin) };
    }
}

export const run = (job: Job, send: Send) =>
    (job.square ? modules : job.animated || job.type === GIF_MIME ? animated : still)(job, send);

if (!("document" in self))
    addEventListener("message", (e: MessageEvent<Job>) => {
        const send: Send = (message, transfer = []) =>
            (self as unknown as Worker).postMessage(message, transfer);
        run(e.data, send).catch((error: Error) => send({ error: error.message }));
    });

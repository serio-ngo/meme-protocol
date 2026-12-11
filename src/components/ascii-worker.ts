import { applyPalette, GIFEncoder, quantize } from "gifenc";
import {
    caption as letter,
    GLYPH,
    paint,
    raster,
    stamp,
    type Frame,
    type Preset,
    type Slot,
} from "../ascii/index.ts";
import { ASCII, ASCII_MEMES, GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";
import { drawCaption } from "./caption-draw.ts";

type Job = {
    bytes: ArrayBuffer;
    type: string;
    caption: string;
    lang: string;
    preset: Preset;
    slots?: readonly Slot[];
    animated?: boolean;
    frames?: ImageBitmap[];
    delay?: number;
};
type Source = { image: CanvasImageSource; width: number; height: number; delay: number };
type Clip = { frames: { frame: Frame; delay: number }[]; repeat: number };

const send = (message: object) => (self as unknown as Worker).postMessage(message);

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

function context(w: number, h: number) {
    const context = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("canvas");
    return context;
}

function glower(w: number, h: number, { glow }: Preset, scale: number) {
    const copy = new OffscreenCanvas(w, h).getContext("2d");
    return (out: OffscreenCanvasRenderingContext2D) => {
        if (!glow || !copy || !("filter" in out)) return;
        copy.drawImage(out.canvas, 0, 0);
        out.save();
        out.globalCompositeOperation = "lighter";
        for (const [blur, alpha] of glow) {
            out.filter = `blur(${blur * scale}px)`;
            out.globalAlpha = alpha;
            out.drawImage(copy.canvas, 0, 0);
        }
        out.restore();
    };
}

function finish(out: OffscreenCanvasRenderingContext2D, { caption, lang, slots }: Job) {
    const { width, height } = out.canvas;
    const picture = { width, height, data: out.getImageData(0, 0, width, height).data };
    if (slots && caption)
        letter(picture, caption.toLocaleUpperCase(lang), slots, ASCII_MEMES.caption);
    stamp(picture, ASCII.logo);
    out.putImageData(new ImageData(picture.data, width, height), 0, 0);
    return picture.data;
}

async function png(frame: Frame, job: Job, scale: number) {
    const { width, height, data } = paint(frame, job.preset, scale);
    const out = context(width, height);
    out.putImageData(new ImageData(data, width, height), 0, 0);
    glower(width, height, job.preset, scale)(out);
    finish(out, job);
    return out.canvas.convertToBlob({ type: "image/png" });
}

async function still(job: Job) {
    const { bytes, type, preset } = job;
    const bitmap = await createImageBitmap(new Blob([bytes], { type }), {
        colorSpaceConversion: "none",
    });
    const { width, height } = bitmap;
    const source = context(width, height);
    source.drawImage(bitmap, 0, 0);
    bitmap.close();
    const frame = raster(source.getImageData(0, 0, width, height).data, width, height, preset);
    send({ blob: await png(frame, job, fit(frame)) });
}

async function* decoded({ bytes, type }: Job) {
    if (type === GIF_MIME) {
        const head = new DataView(bytes);
        const over = gifCeiling({
            bytes: bytes.byteLength,
            pixels: head.getUint16(6, true) * head.getUint16(8, true),
        });
        if (over) throw new Error(over);
    }
    const decoder = new ImageDecoder({ data: bytes, type });
    try {
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const total = track?.frameCount ?? 0;
        const tooMany = gifCeiling({ frames: total });
        if (tooMany) throw new Error(tooMany);
        yield [total, track?.repetitionCount === Infinity ? 0 : track?.repetitionCount || -1];
        for (let i = 0; i < total; i++) {
            const { image } = await decoder.decode({ frameIndex: i });
            try {
                const { displayWidth: width, displayHeight: height, duration } = image;
                yield {
                    image,
                    width,
                    height,
                    delay: duration ? duration / 1000 : GIF_EXPORT.minDelayMs,
                } as Source;
            } finally {
                image.close();
            }
        }
    } finally {
        decoder.close();
    }
}

async function* bitmaps({ frames = [], delay = GIF_EXPORT.minDelayMs }: Job) {
    const tooMany = gifCeiling({ frames: frames.length });
    if (tooMany) throw new Error(tooMany);
    yield [frames.length, 0];
    for (const image of frames)
        try {
            yield { image, width: image.width, height: image.height, delay } as Source;
        } finally {
            image.close();
        }
}

async function decode(job: Job): Promise<Clip> {
    const sources = job.frames ? bitmaps(job) : decoded(job);
    const [total, repeat] = (await sources.next()).value as number[];
    const frames: Clip["frames"] = [];
    let source: OffscreenCanvasRenderingContext2D | undefined;
    let pixels = 0;
    for await (const item of sources) {
        const { image, width: w, height: h, delay } = item as Source;
        const full = gifCeiling({ pixels: (pixels += w * h) });
        if (full) throw new Error(full);
        source ??= context(w, h);
        source.clearRect(0, 0, w, h);
        source.drawImage(image, 0, 0, w, h);
        const data = source.getImageData(0, 0, w, h).data;
        const frame = raster(data, w, h, job.preset, frames.at(-1)?.frame);
        frames.push({ frame, delay });
        if (frames.length === 1) send({ first: await png(frame, job, fit(frame)) });
        send({ done: frames.length, total: (total ?? 1) * 2 });
    }
    return { frames, repeat: repeat ?? 0 };
}

function encode({ frames, repeat }: Clip, job: Job, scale: number) {
    const { caption, lang, preset, slots } = job;
    const [head] = frames;
    if (!head) throw new Error("frames");
    const first = paint(head.frame, preset, scale);
    const { width: w, height: h } = first;
    const out = context(w, h);
    const overlay = new OffscreenCanvas(w, h);
    const layer = overlay.getContext("2d");
    if (!layer) throw new Error("canvas");
    const impact = caption && !slots;
    if (impact) drawCaption(layer, caption, w, h, lang);
    const glow = glower(w, h, preset, scale);
    const compose = (data: Uint8ClampedArray<ArrayBuffer>) => {
        out.putImageData(new ImageData(data, w, h), 0, 0);
        glow(out);
        if (impact) out.drawImage(overlay, 0, 0);
        return finish(out, job);
    };
    const seen = compose(first.data);
    const tints = frames.flatMap(({ frame }) => (frame.colors ? [frame.colors] : []));
    const cells = tints.reduce((n, t) => n + t.length / 3, 0);
    const sample = new Uint8Array(seen.length + (cells + 2) * 4);
    sample.set(seen);
    let at = seen.length;
    for (const rgb of [preset.background, preset.ink, ...tints])
        for (let i = 0; i < rgb.length; i += 3, at += 4)
            sample.set([...rgb.slice(i, i + 3), 255], at);
    const palette = quantize(sample, 256, { format: "rgb565" });
    const gif = GIFEncoder();
    frames.forEach(({ frame, delay }, i) => {
        const data = i ? compose(paint(frame, preset, scale).data) : seen;
        gif.writeFrame(applyPalette(data, palette, "rgb565"), w, h, {
            palette: i ? undefined : palette,
            delay,
            repeat,
        });
        const bytes = gif.bytesView().length;
        const projected = (bytes * frames.length) / (i + 1);
        const settled = i + 1 >= frames.length * ASCII.projectAfter;
        if (scale > 1 && settled && projected > GIF_EXPORT.outputBytes) throw new Error("scale");
        const full = gifCeiling({ output: bytes });
        if (full) throw new Error(full);
        send({ done: frames.length + i + 1, total: frames.length * 2 });
    });
    gif.finish();
    return gif.bytes();
}

async function animated(job: Job) {
    const clip = await decode(job);
    const [single] = clip.frames;
    if (single && clip.frames.length === 1 && !job.frames && job.type !== GIF_MIME)
        return send({ blob: await png(single.frame, job, fit(single.frame)) });
    for (let scale = fit(clip.frames[0]?.frame ?? { cols: 1, rows: 1 }); ; scale--) {
        try {
            const bytes = encode(clip, job, scale);
            return send({ blob: new Blob([bytes.buffer as ArrayBuffer], { type: GIF_MIME }) });
        } catch (error) {
            if ((error as Error).message !== "scale") throw error;
        }
    }
}

addEventListener("message", (e: MessageEvent<Job>) => {
    const job = e.data;
    (job.frames || job.animated || job.type === GIF_MIME ? animated : still)(job).catch(
        (error: Error) => send({ error: error.message }),
    );
});

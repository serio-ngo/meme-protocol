import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { gifCeiling } from "../lib/config.ts";
import { drawCaption } from "./caption-draw.ts";
import { decoded, surface, type Send, type Source } from "./gif-frames.ts";

type Job = { bytes: ArrayBuffer; type: string; caption: string; lang: string };

function makeLayers(w: number, h: number, caption: string, lang: string) {
    const context = surface(w, h).getContext("2d", { willReadFrequently: true });
    const overlay = surface(w, h);
    const layer = overlay.getContext("2d");
    if (!context || !layer) throw new Error("canvas");
    drawCaption(layer, caption, w, h, lang);
    return { context, overlay };
}

export async function run({ bytes, type, caption, lang }: Job, send: Send) {
    const frames = decoded({ bytes, type });
    const [total, repeat] = (await frames.next()).value as number[];
    const gif = GIFEncoder();
    let layers: ReturnType<typeof makeLayers> | undefined;
    let pixels = 0;
    let done = 0;
    for await (const item of frames) {
        const { image, width: w, height: h, delay } = item as Source;
        pixels += w * h;
        const over = gifCeiling({ pixels });
        if (over) throw new Error(over);
        layers ??= makeLayers(w, h, caption, lang);
        const { context, overlay } = layers;
        context.clearRect(0, 0, w, h);
        context.drawImage(image, 0, 0);
        context.drawImage(overlay, 0, 0);
        const { data } = context.getImageData(0, 0, w, h);
        const palette = quantize(data, 256, { format: "rgba4444", oneBitAlpha: true });
        const transparentIndex = palette.findIndex((c) => c[3] === 0);
        gif.writeFrame(applyPalette(data, palette, "rgba4444"), w, h, {
            palette,
            delay,
            repeat,
            transparent: transparentIndex >= 0,
            transparentIndex,
            dispose: 2,
        });
        const full = gifCeiling({ output: gif.bytesView().length });
        if (full) throw new Error(full);
        await send({ done: ++done, total });
    }
    gif.finish();
    const out = gif.bytes();
    const full = gifCeiling({ output: out.length });
    if (full) throw new Error(full);
    send({ bytes: out.buffer }, [out.buffer]);
}

if (!("document" in self))
    addEventListener("message", (e: MessageEvent<Job>) => {
        const send: Send = (message, transfer = []) =>
            (self as unknown as Worker).postMessage(message, transfer);
        run(e.data, send).catch((error: Error) => send({ error: error.message }));
    });

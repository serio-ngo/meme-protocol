import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { GIF_EXPORT, gifCeiling } from "../lib/config.ts";
import { drawCaption } from "./caption-draw.ts";

type Job = { bytes: ArrayBuffer; type: string; caption: string; lang: string };

const send = (message: object, transfer: Transferable[] = []) =>
    (self as unknown as Worker).postMessage(message, transfer);

function makeLayers(w: number, h: number, caption: string, lang: string) {
    const context = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    const overlay = new OffscreenCanvas(w, h);
    const layer = overlay.getContext("2d");
    if (!context || !layer) throw new Error("canvas");
    drawCaption(layer, caption, w, h, lang);
    return { context, overlay };
}

async function encode({ bytes, type, caption, lang }: Job) {
    const head = new DataView(bytes);
    const over = gifCeiling({
        bytes: bytes.byteLength,
        pixels: head.getUint16(6, true) * head.getUint16(8, true),
    });
    if (over) throw new Error(over);
    const decoder = new ImageDecoder({ data: bytes, type });
    try {
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const total = track?.frameCount ?? 0;
        const repeat = track?.repetitionCount === Infinity ? 0 : track?.repetitionCount || -1;
        const over = gifCeiling({ frames: total });
        if (over) throw new Error(over);
        const gif = GIFEncoder();
        let layers: ReturnType<typeof makeLayers> | undefined;
        let pixels = 0;
        for (let i = 0; i < total; i++) {
            const { image } = await decoder.decode({ frameIndex: i });
            try {
                const { displayWidth: w, displayHeight: h } = image;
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
                    delay: image.duration ? image.duration / 1000 : GIF_EXPORT.minDelayMs,
                    repeat,
                    transparent: transparentIndex >= 0,
                    transparentIndex,
                    dispose: transparentIndex >= 0 ? 2 : -1,
                });
            } finally {
                image.close();
            }
            const full = gifCeiling({ output: gif.bytesView().length });
            if (full) throw new Error(full);
            send({ done: i + 1, total });
        }
        gif.finish();
        const out = gif.bytes();
        const full = gifCeiling({ output: out.length });
        if (full) throw new Error(full);
        send({ bytes: out.buffer }, [out.buffer]);
    } finally {
        decoder.close();
    }
}

addEventListener("message", (e: MessageEvent<Job>) => {
    encode(e.data).catch((error: Error) => send({ error: error.message }));
});

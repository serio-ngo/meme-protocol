import { GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";
import { drawGif, parseGif } from "../ascii/gif.ts";

export type Source = { image: CanvasImageSource; width: number; height: number; delay: number };

export type Send = (message: object, transfer?: Transferable[]) => unknown;

export const surface = (width: number, height: number) =>
    "OffscreenCanvas" in self
        ? new OffscreenCanvas(width, height)
        : (Object.assign(document.createElement("canvas"), {
              width,
              height,
          }) as unknown as OffscreenCanvas);

function* parsed(bytes: ArrayBuffer) {
    const gif = parseGif(bytes);
    const { width, height, repeat, pieces } = gif;
    const tooMany = gifCeiling({ frames: pieces.length });
    if (tooMany) throw new Error(tooMany);
    yield [pieces.length, repeat];
    const image = surface(width, height);
    const context = image.getContext("2d");
    if (!context) throw new Error("canvas");
    for (const { data, delay } of drawGif(gif)) {
        context.putImageData(new ImageData(data, width, height), 0, 0);
        yield {
            image,
            width,
            height,
            delay: delay > 10 ? delay : GIF_EXPORT.minDelayMs,
        } as Source;
    }
}

export async function* decoded({ bytes, type }: { bytes: ArrayBuffer; type: string }) {
    if (type === GIF_MIME) {
        const head = new DataView(bytes);
        const over = gifCeiling({
            bytes: bytes.byteLength,
            pixels: head.getUint16(6, true) * head.getUint16(8, true),
        });
        if (over) throw new Error(over);
    }
    if (!("ImageDecoder" in self)) return yield* parsed(bytes);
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

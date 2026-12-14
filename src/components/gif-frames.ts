import { GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";

export type Source = { image: CanvasImageSource; width: number; height: number; delay: number };

export async function* decoded({ bytes, type }: { bytes: ArrayBuffer; type: string }) {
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

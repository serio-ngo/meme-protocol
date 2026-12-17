import assert from "node:assert/strict";
import { test } from "node:test";
import gifenc from "gifenc";
import { drawGif, parseGif } from "../src/ascii/gif.ts";

const { GIFEncoder } = gifenc as unknown as typeof import("gifenc");

test("the GIF decoder restores every pixel, delay and loop count that the encoder wrote", () => {
    const [w, h] = [97, 61];
    const palette = Array.from({ length: 256 }, (_, i) => [i, 255 - i, (i * 7) % 256]);
    const frames = [1, 5, 13].map((k) =>
        Uint8Array.from({ length: w * h }, (_, i) => (i * i * k + (i >> 3)) % 256),
    );
    const gif = GIFEncoder();
    frames.forEach((index, i) =>
        gif.writeFrame(index, w, h, { palette, delay: 100 * (i + 1), repeat: 3 }),
    );
    gif.finish();
    const parsed = parseGif(Uint8Array.from(gif.bytes()).buffer);
    assert.deepEqual([parsed.width, parsed.height, parsed.repeat], [w, h, 3]);
    let n = 0;
    for (const { data, delay } of drawGif(parsed)) {
        assert.equal(delay, 100 * (n + 1));
        frames[n++]!.forEach((c, i) =>
            assert.deepEqual([...data.subarray(i * 4, i * 4 + 4)], [...palette[c]!, 255]),
        );
    }
    assert.equal(n, 3);
});

test("a GIF cut short leaves the missing pixels transparent", () => {
    const [w, h] = [97, 61];
    const palette = Array.from({ length: 256 }, (_, i) => [i, i, i]);
    const gif = GIFEncoder();
    gif.writeFrame(
        Uint8Array.from({ length: w * h }, (_, i) => (i * i) % 256),
        w,
        h,
        { palette },
    );
    gif.finish();
    const bytes = gif.bytes();
    const [frame] = drawGif(parseGif(Uint8Array.from(bytes.slice(0, bytes.length / 2)).buffer));
    assert.equal(frame!.data[3], 255);
    assert.equal(frame!.data.at(-1), 0);
});

test("the GIF decoder refuses bytes that are not a GIF", () => {
    assert.throws(() => parseGif(new Uint8Array(20).buffer));
});

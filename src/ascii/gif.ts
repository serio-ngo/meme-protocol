type Piece = {
    x: number;
    y: number;
    w: number;
    h: number;
    palette: Uint8Array;
    clear: number;
    dispose: number;
    delay: number;
    interlaced: boolean;
    bits: number;
    data: Uint8Array;
};

function unpack(data: Uint8Array, least: number, size: number) {
    const out = new Uint8Array(size);
    const prefix = new Uint16Array(4096);
    const suffix = Uint8Array.from({ length: 4096 }, (_, i) => i);
    const stack = new Uint8Array(4097);
    const clear = 1 << least;
    let [next, width, old, first, held, bits, n] = [clear + 2, least + 1, -1, 0, 0, 0, 0];
    for (const byte of data) {
        held |= byte << bits;
        bits += 8;
        while (bits >= width) {
            const code = held & ((1 << width) - 1);
            held >>= width;
            bits -= width;
            if (code === clear) {
                [next, width, old] = [clear + 2, least + 1, -1];
                continue;
            }
            if (code === clear + 1 || code > next || (old < 0 && code > clear))
                return out.subarray(0, n);
            let at = code;
            let top = 0;
            if (code === next) {
                stack[top++] = first;
                at = old;
            }
            for (; at >= clear; at = prefix[at]!) stack[top++] = suffix[at]!;
            stack[top++] = first = at;
            while (top && n < size) out[n++] = stack[--top]!;
            if (old >= 0 && next < 4096) {
                prefix[next] = old;
                suffix[next++] = first;
                if (next === 1 << width && width < 12) width++;
            }
            old = code;
        }
    }
    return out.subarray(0, n);
}

const rowsOf = (h: number, interlaced: boolean) =>
    (interlaced
        ? [
              [0, 8],
              [4, 8],
              [2, 4],
              [1, 2],
          ]
        : [[0, 1]]
    ).flatMap(([from = 0, step = 1]) =>
        Array.from(
            { length: Math.max(0, Math.ceil((h - from) / step)) },
            (_, i) => from + i * step,
        ),
    );

export function parseGif(bytes: ArrayBuffer) {
    const b = new Uint8Array(bytes);
    if (String.fromCharCode(...b.subarray(0, 4)) !== "GIF8") throw new Error("media");
    let at = 6;
    const u16 = () => b[at++]! | (b[at++]! << 8);
    const table = (flags: number) =>
        flags & 128 ? b.subarray(at, (at += 3 << ((flags & 7) + 1))) : undefined;
    const blocks = () => {
        const parts: number[] = [];
        for (let size = b[at++]; size; size = b[at++]) {
            for (const v of b.subarray(at, at + size)) parts.push(v);
            at += size;
        }
        return Uint8Array.from(parts);
    };
    const [width, height] = [u16(), u16()];
    const flags = b[at]!;
    at += 3;
    const shared = table(flags) ?? new Uint8Array(768);
    const pieces: Piece[] = [];
    let repeat = -1;
    let next = { clear: -1, dispose: 0, delay: 0 };
    while (at < b.length) {
        const kind = b[at++];
        if (kind === 0x21) {
            const label = b[at++];
            const body = blocks();
            if (label === 0xf9)
                next = {
                    clear: body[0]! & 1 ? body[3]! : -1,
                    dispose: (body[0]! >> 2) & 7,
                    delay: (body[1]! | (body[2]! << 8)) * 10,
                };
            else if (label === 0xff && String.fromCharCode(...body.subarray(0, 8)) === "NETSCAPE")
                repeat = body[12]! | (body[13]! << 8);
        } else if (kind === 0x2c) {
            const [x, y, w, h] = [u16(), u16(), u16(), u16()];
            const own = b[at++]!;
            const palette = table(own) ?? shared;
            const bits = b[at++]!;
            const data = blocks();
            pieces.push({ x, y, w, h, palette, ...next, interlaced: !!(own & 64), bits, data });
            next = { clear: -1, dispose: 0, delay: 0 };
        } else break;
    }
    return { width, height, repeat, pieces };
}

export function* drawGif({ width, height, pieces }: ReturnType<typeof parseGif>) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (const {
        x,
        y,
        w,
        h,
        palette,
        clear,
        dispose,
        delay,
        interlaced,
        bits,
        data: raw,
    } of pieces) {
        const before = dispose === 3 ? data.slice() : undefined;
        const pixels = unpack(raw, bits, w * h);
        rowsOf(h, interlaced).forEach((row, i) => {
            for (let c = 0; c < Math.min(w, width - x) && y + row < height; c++) {
                const index = pixels[i * w + c];
                if (index === undefined || index === clear) continue;
                const to = ((y + row) * width + x + c) * 4;
                for (let k = 0; k < 3; k++) data[to + k] = palette[index * 3 + k] ?? 0;
                data[to + 3] = 255;
            }
        });
        yield { data, delay };
        if (before) data.set(before);
        if (dispose === 2)
            for (let row = y; row < Math.min(height, y + h); row++)
                data.fill(0, (row * width + x) * 4, (row * width + Math.min(width, x + w)) * 4);
    }
}

import { ASCII_MIX } from "./config.ts";
import type { Plan } from "./selection.ts";

export type Tiles = (ids: string[]) => Promise<Map<string, Uint8Array>>;

const through = async (data: Uint8Array, stream: CompressionStream | DecompressionStream) =>
    new Uint8Array(
        await new Response(
            new Blob([data as BufferSource]).stream().pipeThrough(stream),
        ).arrayBuffer(),
    );

export const tilesFrom =
    (db: D1Database): Tiles =>
    async (ids) => {
        const { results } = await db
            .prepare(
                `SELECT id, gray FROM ascii_tiles WHERE id IN (${ids.map(() => "?").join(", ")})`,
            )
            .bind(...ids)
            .all<{ id: string; gray: ArrayLike<number> }>();
        return new Map(
            await Promise.all(
                results.map(
                    async (r) =>
                        [
                            r.id,
                            await through(new Uint8Array(r.gray), new DecompressionStream("gzip")),
                        ] as const,
                ),
            ),
        );
    };

const CRC = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function chunk(type: string, data: Uint8Array) {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(
        [...type].map((c) => c.charCodeAt(0)),
        4,
    );
    out.set(data, 8);
    let c = ~0;
    for (const b of out.subarray(4, 8 + data.length)) c = CRC[(c ^ b) & 255]! ^ (c >>> 8);
    view.setUint32(8 + data.length, ~c >>> 0);
    return out;
}

export async function compose(plan: Plan, tiles: Map<string, Uint8Array>) {
    const side = ASCII_MIX.tile;
    const [cols, rows] = ASCII_MIX.layouts[plan.layout];
    const cell = side / cols;
    const step = side / cell;
    const height = cell * rows;
    const raw = new Uint8Array((side + 1) * height);
    plan.memes.forEach((id, k) => {
        const tile = tiles.get(id);
        if (tile?.length !== side * side) throw new Error(`tile_missing: ${id}`);
        const x0 = (k % cols) * cell;
        const y0 = Math.floor(k / cols) * cell;
        for (let y = 0; y < cell; y++)
            for (let x = 0; x < cell; x++) {
                let sum = 0;
                for (let dy = 0; dy < step; dy++)
                    for (let dx = 0; dx < step; dx++)
                        sum += tile[(y * step + dy) * side + x * step + dx]!;
                raw[(y0 + y) * (side + 1) + 1 + x0 + x] = Math.round(sum / step ** 2);
            }
    });
    const head = new Uint8Array(13);
    new DataView(head.buffer).setUint32(0, side);
    new DataView(head.buffer).setUint32(4, height);
    head[8] = 8;
    const parts = [
        Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
        chunk("IHDR", head),
        chunk("IDAT", await through(raw, new CompressionStream("deflate"))),
        chunk("IEND", new Uint8Array()),
    ];
    let text = "";
    for (const part of parts)
        for (let i = 0; i < part.length; i += 0x8000)
            text += String.fromCharCode(...part.subarray(i, i + 0x8000));
    return `data:image/png;base64,${btoa(text)}`;
}

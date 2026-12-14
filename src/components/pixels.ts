import { ASCII_ART, DECOR } from "../lib/config.ts";
import { shade } from "./ascii-art.ts";

const filled = (bitmap: readonly string[], x0: number, y0: number, x1: number, y1: number) => {
    let area = 0;
    for (let r = Math.max(0, Math.floor(y0)); r < Math.min(bitmap.length, Math.ceil(y1)); r++)
        for (let c = Math.max(0, Math.floor(x0)); c < Math.ceil(x1); c++)
            if (bitmap[r]?.[c] === "X")
                area +=
                    (Math.min(x1, c + 1) - Math.max(x0, c)) *
                    (Math.min(y1, r + 1) - Math.max(y0, r));
    return area / ((x1 - x0) * (y1 - y0));
};

export function ascii(
    bitmap: readonly string[],
    cell: number,
    keep: (c: number, r: number) => boolean = () => true,
) {
    const w = Math.max(...bitmap.map((r) => r.length));
    const cw = cell * ASCII_ART.charAspect;
    const x = -cw / 2;
    const y = -cell / 2;
    const lines = Array.from({ length: Math.ceil((bitmap.length - y) / cell) }, (_, r) =>
        Array.from({ length: Math.ceil((w - x) / cw) }, (_, c) =>
            keep(c, r)
                ? shade(
                      filled(
                          bitmap,
                          x + c * cw,
                          y + r * cell,
                          x + (c + 1) * cw,
                          y + (r + 1) * cell,
                      ),
                  )
                : " ",
        )
            .join("")
            .trimEnd(),
    );
    return { lines, x, y, cw, cell };
}

function icon(rows: string[]) {
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    const m = Math.max(w, h);
    return {
        ...ascii(rows, 1 / ASCII_ART.iconRowsPerPixel),
        vb: `${-(m - w) / 2} ${-(m - h) / 2} ${m} ${m}`,
    };
}

const rows = {
    sparkle: [
        "....X....",
        "....X....",
        "...XXX...",
        "..XXXXX..",
        "XXXXXXXXX",
        "..XXXXX..",
        "...XXX...",
        "....X....",
        "....X....",
    ],
    write: [
        "XXXXXXXXXXXX",
        "X..........X",
        "X.XXXXXXXX.X",
        "X..........X",
        "X.XXXXX....X",
        "X..........X",
        "XXXXXXXXXXXX",
        ".XX.........",
        ".X..........",
    ],
    pad: [
        "XXXXXXXXXXX",
        "X....X....X",
        "X....X.XX.X",
        "X....X.XX.X",
        "X....X....X",
        "XXXXXXXXXXX",
        "X....X....X",
        "X....X....X",
        "X....X....X",
        "X....X....X",
        "XXXXXXXXXXX",
    ],
    pick: [
        "X.......",
        "XX......",
        "XXX.....",
        "XXXX....",
        "XXXXX...",
        "XXXXXX..",
        "XXXXXXX.",
        "XXXX....",
        "XX.XX...",
        "X..XX...",
        "....XX..",
        "....XX..",
    ],
    joy: ["XX..X..", "XX...X.", "......X", "......X", "XX....X", "XX....X", ".X...X.", "X...X.."],
    sadness: [
        "XX....X",
        "XX...X.",
        "....X..",
        "....X..",
        "XX..X..",
        "XX..X..",
        ".X...X.",
        "X.....X",
    ],
    surprise: [
        ".......",
        "XX.....",
        "XX..XX.",
        "...X..X",
        "...X..X",
        "XX.X..X",
        "XX..XX.",
        ".......",
    ],
    calm: [".....X.", "XX...X.", "XX...X.", ".....X.", ".....X.", "XX...X.", "XX...X.", ".....X."],
    arrow: ["...X...", "...XX..", "XXXXXX.", "XXXXXXX", "XXXXXX.", "...XX..", "...X..."],
    shield: [
        ".XXXXXXXXXX.",
        "XX........XX",
        "X..........X",
        "X.......X..X",
        "X......X...X",
        "X.X...X....X",
        "X..X.X.....X",
        "X...X......X",
        "XX........XX",
        ".XX......XX.",
        "..XXX..XXX..",
        "....XXXX....",
    ],
    people: [
        "...XX....XX.",
        "..XXXX..XXXX",
        "..XXXX..XXXX",
        "...XX....XX.",
        "............",
        ".XXXXXX.XXXX",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
    ],
    code: ["..X.......X..", ".X.....X...X.", "X.....X.....X", ".X...X.....X.", "..X.X.....X.."],
    person: [
        "....XXXX....",
        "...XXXXXX...",
        "...XXXXXX...",
        "....XXXX....",
        "............",
        "..XXXXXXXX..",
        ".XXXXXXXXXX.",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
    ],
    robot: [
        ".....XX.....",
        ".....XX.....",
        ".XXXXXXXXXX.",
        ".X........X.",
        ".X.XX..XX.X.",
        ".X........X.",
        ".X..XXXX..X.",
        ".XXXXXXXXXX.",
        "XX........XX",
        ".XXXXXXXXXX.",
    ],
    intent: [
        "XXXXXXXXXX",
        "X........X",
        "X.XXXXXX.X",
        "X........X",
        "XXXXXXXXXX",
        ".XX.......",
        ".X........",
    ],
    reply: [
        "...X......",
        "..XX......",
        ".XXXXXXXX.",
        "XXXXXXXXXX",
        ".XXXXXXXXX",
        "..XX.....X",
        "...X.....X",
        ".........X",
    ],
    noAds: [
        "....XXXX....",
        "..XX....XX..",
        ".XXX......X.",
        ".X..X.....X.",
        "X....X.....X",
        "X.....X....X",
        "X......X...X",
        "X.......X..X",
        ".X.......XX.",
        ".X........X.",
        "..XX....XX..",
        "....XXXX....",
    ],
    mask: [
        ".XXXXXXXXXX.",
        "XXXXXXXXXXXX",
        "XX...XX...XX",
        "XX...XX...XX",
        "XXXXX..XXXXX",
        ".XXX....XXX.",
    ],
    check: [
        "XXXXXXXXXXXX",
        "X..........X",
        "X........X.X",
        "X.......XX.X",
        "X.X....XX..X",
        "X.XX..XX...X",
        "X..XXXX....X",
        "X...XX.....X",
        "X..........X",
        "XXXXXXXXXXXX",
    ],
    memes: [
        "XXXX.XXXX",
        "XXXX.XXXX",
        "XXXX.XXXX",
        "XXXX.XXXX",
        ".........",
        "XXXX.XXXX",
        "XXXX.XXXX",
        "XXXX.XXXX",
        "XXXX.XXXX",
    ],
};

export type IconName = keyof typeof rows;
export const ICONS = Object.fromEntries(
    Object.entries(rows).map(([name, bitmap]) => [name, icon(bitmap)]),
) as Record<IconName, ReturnType<typeof icon>>;

export const memes = [
    [
        "..X........X..",
        ".XXX......XXX.",
        ".XXXX....XXXX.",
        ".XXXXXXXXXXXX.",
        "XXXXXXXXXXXXXX",
        "XXX.XXXXXX.XXX",
        "XXXXXXXXXXXXXX",
        "XXXXXX..XXXXXX",
        ".XXXXXXXXXXXX.",
        ".XXXX....XXXX.",
        "..XXXXXXXXXX..",
        "....XXXXXX....",
    ],
    [
        ".XXX....XXX.",
        "XXXXX..XXXXX",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
        ".XXXXXXXXXX.",
        "..XXXXXXXX..",
        "...XXXXXX...",
        "....XXXX....",
        ".....XX.....",
    ],
    rows.joy,
    rows.write,
    [
        "....X.X.X.X.X....",
        "....X.X.X.X.X....",
        "...XXXXXXXXXXX...",
        "...X.........X...",
        "XXXX..XXXXX..XXXX",
        "...X.XXXXXXX.X...",
        "XXXX.X..X..X.XXXX",
        "...X.X..X..X.X...",
        "XXXX.XXX.XXX.XXXX",
        "...X..XXXXX..X...",
        "XXXX..X.X.X..XXXX",
        "...X.........X...",
        "...XXXXXXXXXXX...",
        "....X.X.X.X.X....",
        "....X.X.X.X.X....",
    ],
    [
        "...XXXXXX...",
        "..XXXXXXXX..",
        ".XXXXXXXXXX.",
        ".XXXXXXXXXX.",
        "XXX..XX..XXX",
        "XXX..XX..XXX",
        "XXX..XX..XXX",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
        "XXXXXXXXXXXX",
        "XXX.XXXX.XXX",
        "XX...XX...XX",
    ],
];

const noise = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
};

export const SPRITES = memes.map((bitmap) => {
    const cell = DECOR.spriteChar / DECOR.spriteCell;
    const step = (c: number, r: number) => Math.floor(noise(r * 31 + c * 7) * DECOR.spriteSteps);
    const parts = Array.from({ length: DECOR.spriteSteps }, (_, k) =>
        ascii(bitmap, cell, (c, r) => step(c, r) === k),
    );
    return { w: bitmap[0]?.length ?? 0, h: bitmap.length, parts };
});

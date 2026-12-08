import { DECOR } from "../lib/config.ts";

const square = (c: number, r: number, g: number) => {
    const s = 1 - 2 * g;
    return `M${c + g} ${r + g}h${s}v${s}h-${s}Z`;
};

function icon(rows: string[]) {
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    const m = Math.max(w, h);
    const d = rows
        .flatMap((row, r) => [...row].map((x, c) => (x === "X" ? square(c, r, 0) : "")))
        .join("");
    return { d, vb: `${-(m - w) / 2} ${-(m - h) / 2} ${m} ${m}` };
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

const memes = [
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
    const parts: string[] = Array.from({ length: DECOR.spriteSteps }, () => "");
    bitmap.forEach((row, r) =>
        [...row].forEach((x, c) => {
            if (x === "X")
                parts[Math.floor(noise(r * 31 + c * 7) * DECOR.spriteSteps)] += square(
                    c,
                    r,
                    DECOR.spriteGap,
                );
        }),
    );
    return { w: bitmap[0]?.length ?? 0, h: bitmap.length, parts };
});

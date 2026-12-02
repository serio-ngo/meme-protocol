import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const SIZE = 240;
const FACES = [
    ["smile", "joy", "radość", [["happy", "yes", "great"], ["szczęście", "tak", "super"]], "I am happy about this.", "Cieszę się z tego.", "a smiling face", "uśmiechnięta buźka"],
    ["frown", "sadness", "smutek", [["sad", "sorry", "bad news"], ["smutek", "przykro", "zła wiadomość"]], "This makes me sad.", "Smuci mnie to.", "a frowning face", "smutna buźka"],
    ["flat", "neutral", "obojętność", [["meh", "whatever", "tired"], ["obojętnie", "wszystko jedno", "zmęczenie"]], "I have no strong feelings about it.", "Nie mam w tej sprawie zdania.", "a face with a flat mouth", "buźka z prostą linią ust"],
    ["open", "surprise", "zaskoczenie", [["wow", "shock", "really"], ["wow", "szok", "serio"]], "I did not expect that.", "Tego nikt się nie spodziewał.", "a face with an open round mouth", "buźka z otwartymi ustami"],
    ["wink", "irony", "ironia", [["joke", "irony", "wink"], ["żart", "ironia", "mrugnięcie"]], "I am joking, do not take it literally.", "Żartuję, nie bierz tego dosłownie.", "a winking face", "mrugająca buźka"],
    ["cross", "refusal", "odmowa", [["no", "decline", "boundary"], ["nie", "odmowa", "granica"]], "I want to say no politely.", "Chcę grzecznie odmówić.", "a face with crossed-out eyes", "buźka z przekreślonymi oczami"],
];
const COLORS = [
    ["yellow", "żółtym", [250, 214, 72]],
    ["blue", "niebieskim", [96, 160, 230]],
    ["green", "zielonym", [110, 196, 120]],
    ["pink", "różowym", [240, 140, 180]],
];

function png(pixels) {
    const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
    for (let y = 0; y < SIZE; y++) pixels.copy(raw, y * (SIZE * 3 + 1) + 1, y * SIZE * 3, (y + 1) * SIZE * 3);
    const chunk = (type, data) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length);
        const td = Buffer.concat([Buffer.from(type), data]);
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(td));
        return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(SIZE, 0);
    ihdr.writeUInt32BE(SIZE, 4);
    ihdr.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function draw(face, bg) {
    const px = Buffer.alloc(SIZE * SIZE * 3);
    const set = (x, y, c) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && px.set(c, (y * SIZE + x) * 3);
    const disc = (cx, cy, r, c) => {
        for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, c);
    };
    const line = (x0, y0, x1, y1, c, w = 4) => {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let i = 0; i <= n; i++) disc(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, c);
    };
    const ink = [30, 25, 20];
    for (let i = 0; i < SIZE * SIZE; i++) px.set([250, 248, 244], i * 3);
    disc(120, 120, 100, bg);
    if (face === "cross") {
        line(70, 80, 100, 110, ink);
        line(100, 80, 70, 110, ink);
        line(140, 80, 170, 110, ink);
        line(170, 80, 140, 110, ink);
    } else {
        disc(85, 95, 12, ink);
        if (face === "wink") line(140, 95, 170, 95, ink);
        else disc(155, 95, 12, ink);
    }
    const arc = (dir) => {
        for (let x = 80; x <= 160; x++) disc(x, Math.round(160 + dir * (1 - ((x - 120) / 40) ** 2) * 18), 4, ink);
    };
    if (face === "smile" || face === "wink") arc(1);
    else if (face === "frown") arc(-1);
    else if (face === "open") disc(120, 160, 18, ink);
    else line(85, 160, 155, 160, ink);
    return png(px);
}

mkdirSync("fixtures/images", { recursive: true });
const records = [];
for (const [face, category, , [kw, kwPl], meaning, meaningPl, alt, altPl] of FACES)
    for (const [color, colorPl, rgb] of COLORS) {
        const asset_id = `fixture-${face}-${color}`;
        writeFileSync(`fixtures/images/${asset_id}.png`, draw(face, rgb));
        records.push({
            asset_id,
            family_id: `fixture-${face}-${color}`,
            modes: ["intent", "reply"],
            category,
            keywords: kw,
            meaning,
            alt: `${alt[0].toUpperCase()}${alt.slice(1)} on a ${color} circle.`,
            source_url: "https://github.com/serio-ngo/meme-protocol/blob/main/scripts/fixtures.mjs",
            licence: "MIT",
            mime: "image/png",
            translations: { pl: { keywords: kwPl, meaning: meaningPl, alt: `${altPl[0].toUpperCase()}${altPl.slice(1)} na ${colorPl} kole.` } },
        });
    }
writeFileSync("fixtures/catalogue.json", `${JSON.stringify(records, null, 2)}\n`);
console.log(`${records.length} synthetic records`);

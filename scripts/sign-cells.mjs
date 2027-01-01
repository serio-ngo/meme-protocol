import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "@playwright/test";
import { raster } from "../src/ascii/index.ts";
import { ASCII, LIFE, SIGN } from "../src/lib/config.ts";

const db = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort())
    db.exec(readFileSync(`migrations/${file}`, "utf8"));
const signs = db.prepare("SELECT id, svg FROM signs WHERE type = 'daily' ORDER BY id").all();
const [width, height] = SIGN.svg;
const browser = await chromium.launch();
const pixels = await (
    await browser.newPage()
).evaluate(
    async ([svgs, w, h]) =>
        Promise.all(
            svgs.map(async (svg) => {
                const img = new globalThis.Image();
                img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
                await img.decode();
                const context = new globalThis.OffscreenCanvas(w, h).getContext("2d");
                context.drawImage(img, 0, 0, w, h);
                return new Uint8Array(context.getImageData(0, 0, w, h).data.buffer).toBase64();
            }),
        ),
    [signs.map((s) => s.svg), width, height],
);
await browser.close();

const row = new RegExp(`.{${LIFE.cols}}`, "g");
for (const [i, { id }] of signs.entries()) {
    const rgba = new Uint8ClampedArray(Buffer.from(pixels[i], "base64"));
    const preset = { ...ASCII.versions.asciiMono, cols: LIFE.cols };
    const lines = raster(rgba, width, height, preset).cells.match(row);
    const cells = lines.map((line) => line.trimEnd()).join("\n");
    console.log(
        `UPDATE signs SET cells = '${cells.replaceAll("'", "''")}' WHERE type = 'daily' AND id = ${id};`,
    );
}

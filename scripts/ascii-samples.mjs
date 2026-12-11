import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { ASCII, ASCII_TOOLS, PRESETS } from "../src/lib/config.ts";

const { hard: HARD, cols, throttle: THROTTLE, origin: SECURE } = ASCII_TOOLS.samples;
const DENSITY = { id: PRESETS.image.balanced[0], cols };
const root = new URL("../", import.meta.url);
const out = new URL("test-results/ascii-samples/", root);
const assets = new URL("dist/client/_astro/", root);

const worker = await readFile(
    new URL(
        (await readdir(assets)).find((f) => /^ascii-worker-.*\.js$/.test(f)),
        assets,
    ),
    "utf8",
);
const catalogue = [
    ...JSON.parse(await readFile(new URL("catalogue/images.json", root), "utf8")),
    ...JSON.parse(await readFile(new URL("catalogue/gifs.json", root), "utf8")),
];
const pick = (id) => catalogue.find((m) => m.asset_id === id);
const memes = ["image", "gif"].flatMap((media) =>
    [...PRESETS[media].balanced, HARD[media]].map(pick),
);

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage();
const cdp = await page.context().newCDPSession(page);
await page.route(SECURE, (route) => route.fulfill({ contentType: "text/html", body: "" }));
await page.goto(SECURE);
await page.evaluate((code) => {
    globalThis.convert = (bytes, type, preset) =>
        new Promise((ok, fail) => {
            const w = new globalThis.Worker(
                URL.createObjectURL(new Blob([code], { type: "text/javascript" })),
            );
            const start = performance.now();
            let first;
            w.onmessage = async ({ data }) => {
                if (data.first) first ??= performance.now() - start;
                if (data.error) fail(new Error(data.error));
                if (!data.blob) return;
                const ms = performance.now() - start;
                w.terminate();
                const bytes = await new Promise((done) => {
                    const reader = new globalThis.FileReader();
                    reader.onload = () => done(String(reader.result).split(",")[1]);
                    reader.readAsDataURL(data.blob);
                });
                ok({ ms: Math.round(ms), first: first && Math.round(first), bytes });
            };
            w.postMessage({
                bytes: new Uint8Array(bytes).buffer,
                type,
                caption: "",
                lang: "en",
                preset,
            });
        });
}, worker);

const convert = (bytes, mime, preset) =>
    page.evaluate(([b, t, p]) => globalThis.convert(b, t, p), [[...bytes], mime, preset]);
const ext = (mime) => (mime === "image/gif" ? "gif" : "png");
await mkdir(out, { recursive: true });
const times = [];
for (const meme of memes) {
    const source = Buffer.from(await (await fetch(meme.url)).arrayBuffer());
    await writeFile(new URL(`${meme.asset_id}.original.${meme.url.split(".").pop()}`, out), source);
    for (const [version, preset] of Object.entries(ASCII.versions)) {
        const result = await convert(source, meme.mime, preset);
        await writeFile(
            new URL(`${meme.asset_id}.${version}.${ext(meme.mime)}`, out),
            Buffer.from(result.bytes, "base64"),
        );
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
        const slow = await convert(source, meme.mime, preset);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        times.push({
            id: meme.asset_id,
            version,
            bytesIn: source.length,
            bytesOut: Buffer.byteLength(result.bytes, "base64"),
            ms: result.ms,
            firstMs: result.first,
            ms4x: slow.ms,
            firstMs4x: slow.first,
        });
        console.log(JSON.stringify(times.at(-1)));
    }
}
const dense = pick(DENSITY.id);
const source = Buffer.from(await (await fetch(dense.url)).arrayBuffer());
for (const cols of DENSITY.cols) {
    const result = await convert(source, dense.mime, { ...ASCII.versions.asciiGlow, cols });
    await writeFile(
        new URL(`${dense.asset_id}.asciiGlow.${cols}cols.png`, out),
        Buffer.from(result.bytes, "base64"),
    );
}
await writeFile(new URL("times.json", out), JSON.stringify(times, null, 2));
await browser.close();

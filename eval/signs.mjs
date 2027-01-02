import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { paint, raster } from "../src/ascii/index.ts";
import { ASCII, SERVER, SIGN } from "../src/lib/config.ts";
import { MadeSign } from "../src/lib/schema.ts";
import { names } from "../src/lib/score.ts";
import * as v from "valibot";
import { answered, model } from "./provider.mjs";
import KEYS from "./signs.json" with { type: "json" };

const [width, height] = SIGN.svg;
const { judges, sheet: SHEET, first: FIRST, least } = SERVER.SIGN;
const tile = SIGN.tile.map((t, i) => [i, [t, t, t]]);
const digest = (text) => createHash("sha256").update(text).digest("hex");

export const stored = () => {
    const db = new DatabaseSync(":memory:");
    for (const file of readdirSync("migrations").sort())
        db.exec(readFileSync(`migrations/${file}`, "utf8"));
    return db
        .prepare("SELECT * FROM signs WHERE cells IS NOT NULL ORDER BY type, id")
        .all()
        .map((r) => ({
            id: r.id,
            from: r.year_from,
            to: r.year_to,
            text: JSON.parse(r.text),
            svg: r.svg,
            ai: { pick: r.ai_pick, from: r.ai_from },
        }));
};

export async function studio() {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const pixels = async (svg) =>
        Uint8ClampedArray.from(
            Buffer.from(
                await page.evaluate(
                    async ([svg, w, h]) => {
                        const img = new globalThis.Image();
                        img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
                        await img.decode();
                        const context = new globalThis.OffscreenCanvas(w, h).getContext("2d");
                        context.drawImage(img, 0, 0, w, h);
                        return new Uint8Array(
                            context.getImageData(0, 0, w, h).data.buffer,
                        ).toBase64();
                    },
                    [svg, width, height],
                ),
                "base64",
            ),
        );
    const frame = (rgba, cols) =>
        raster(rgba, width, height, { ...ASCII.versions.asciiMono, cols });
    const sheet = (rgbas, first, cols) =>
        page.evaluate(
            ([tiles, first, w, h, smooth]) => {
                const [head, gap] = [34, 10];
                const rows = Math.ceil(tiles.length / 3);
                const canvas = new globalThis.OffscreenCanvas(
                    3 * (w + gap),
                    rows * (h + head + gap),
                );
                const context = canvas.getContext("2d");
                context.fillStyle = "#333";
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.font = "700 24px Arial";
                for (const [i, t] of tiles.entries()) {
                    const [x, y] = [(i % 3) * (w + gap), Math.floor(i / 3) * (h + head + gap)];
                    context.fillStyle = "#ffd54a";
                    context.fillText(String(first + i), x + 6, y + 25);
                    context.fillStyle = "#111";
                    context.fillRect(x, y + head, w, h);
                    const own = new globalThis.OffscreenCanvas(t.width, t.height);
                    const data = new Uint8ClampedArray(Uint8Array.fromBase64(t.data).buffer);
                    own.getContext("2d").putImageData(
                        new globalThis.ImageData(data, t.width, t.height),
                        0,
                        0,
                    );
                    context.imageSmoothingEnabled = smooth;
                    context.imageSmoothingQuality = "high";
                    const scale = Math.min(w / t.width, h / t.height);
                    const [dw, dh] = [t.width * scale, t.height * scale];
                    context.drawImage(own, x + (w - dw) / 2, y + head + (h - dh) / 2, dw, dh);
                }
                return canvas
                    .convertToBlob({ type: "image/png" })
                    .then(async (b) => new Uint8Array(await b.arrayBuffer()).toBase64());
            },
            [
                rgbas.map((rgba) => {
                    const preset = {
                        ...ASCII.versions.asciiMono,
                        cols,
                        tile: cols < SIGN.cols[2] ? undefined : tile,
                    };
                    const p = paint(raster(rgba, width, height, preset), preset, 1);
                    return { ...p, data: Buffer.from(p.data.buffer).toString("base64") };
                }),
                first,
                width,
                height,
                cols > 100,
            ],
        );
    return { pixels, frame, sheet, close: () => browser.close() };
}

const named = (sign, answer) => {
    const key = KEYS[sign.text[0]];
    if (!key) throw new Error(`no pattern for ${sign.text[0]}`);
    return !!answer?.names.slice(0, 3).some((n) => new RegExp(key, "i").test(n));
};

export async function judge(signs, { pixels, sheet }) {
    const order = [...signs].sort((a, b) => digest(a.text[0]).localeCompare(digest(b.text[0])));
    const rgbas = [];
    for (const sign of order) rgbas.push(await pixels(sign.svg));
    const marks = new Map(order.map((s) => [s, { said: {} }]));
    const jobs = [];
    for (let at = 0; at < order.length; at += SHEET) {
        const part = order.slice(at, at + SHEET);
        const options = part.map((s) => names(s.text));
        const questions = options
            .map((o, i) => `${at + i + 1}. ${o.map(([, n], k) => `${"abcd"[k]}) ${n}`).join("  ")}`)
            .join("\n");
        for (const cols of [40, 64, 128, 0]) {
            const image = await sheet(rgbas.slice(at, at + SHEET), at + 1, cols || 40);
            for (const judge of judges)
                jobs.push({ part, at, cols, judge, options, image, ...(!cols && { questions }) });
        }
    }
    const usage = {};
    const run = async ({ part, at, cols, judge, options, image, questions }) => {
        const { data, status } = await model({ kind: "judge", model: judge, image, questions });
        const pictures = status === 200 && answered(data)?.pictures;
        if (!pictures)
            throw new Error(`${judge} HTTP ${status} ${JSON.stringify(data).slice(0, 200)}`);
        const sum = (usage[judge] ??= { input: 0, output: 0 });
        sum.input += data.usage.input_tokens;
        sum.output += data.usage.output_tokens;
        for (const [i, sign] of part.entries()) {
            const answer = pictures.find((p) => p.n === at + i + 1);
            const mark = marks.get(sign);
            const ok = cols
                ? named(sign, answer)
                : options[i]["abcd".indexOf(answer?.pick)]?.[0] === 0;
            (mark[cols] ??= []).push(ok);
            if (cols && !ok) (mark.said[cols] ??= []).push(answer?.names[0] ?? answer?.see ?? "-");
        }
    };
    const queue = jobs.values();
    await Promise.all(
        Array.from({ length: 6 }, async () => {
            for (const job of queue) await run(job);
        }),
    );
    return { marks, usage };
}

export const passes = (m) => m[128].every(Boolean) && m[40].some(Boolean) && m[0].some(Boolean);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const signs = stored();
    for (const sign of signs) v.parse(MadeSign, sign);
    const first = signs.filter((s) => s.id <= FIRST);
    const room = await studio();
    const faults = [];
    for (const group of [first, signs.filter((s) => s.id > FIRST)]) {
        if (!group.length) continue;
        const { marks, usage } = await judge(group, room);
        const count = (cols) => [...marks.values()].flatMap((m) => m[cols]).filter(Boolean).length;
        console.log(
            `${group.length} signs: ${[40, 64, 128].map((c) => `${count(c)} at ${c}`).join(", ")}, ${count(0)} with names, of ${2 * group.length}`,
            JSON.stringify(usage),
        );
        if (group === first)
            for (const [cols, limit] of Object.entries(least))
                if (count(cols) < limit) faults.push(`first signs at ${cols}: ${count(cols)}`);
        for (const [sign, m] of marks)
            if (group === first ? !m[0].some(Boolean) : !passes(m))
                faults.push(`${sign.text[0]} ${JSON.stringify(m)}`);
    }
    await room.close();
    console.log(faults.join("\n") || "every sign passes");
    process.exitCode = faults.length ? 1 : 0;
}

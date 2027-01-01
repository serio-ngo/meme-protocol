import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { parseGif } from "../../src/ascii/gif.ts";
import { ACTIVITY } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, cell, gif, gifDelays, png } from "./app.ts";

const bits = (...names: (keyof typeof ACTIVITY)[]) =>
    names.reduce((m, n) => m | (1 << ACTIVITY[n]), 0);

const gifCell = (page: Page) => cell(page, "t1-1");

async function pick(page: Page) {
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await gifCell(page).locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
}

async function caption(page: Page, text: string) {
    await gifCell(page).locator("[data-tool=edit]").click();
    await gifCell(page).locator(".caption-input").fill(text);
    await gifCell(page).locator("[data-tool=done]").click();
}

async function menu(page: Page, name: string) {
    await gifCell(page).locator("[data-tool=share]").click();
    await gifCell(page).locator(`[data-tool=${name}]`).click();
}

async function mask(page: Page) {
    const request = page.waitForRequest("**/api/activity");
    await page.locator("#edit").click();
    return (await request).postDataJSON().masks[1] as number;
}

const frames = (page: Page, out: number[], source: number[]) =>
    page.evaluate(
        async ([a, b]) => {
            const read = async (data: number[]) => {
                const decoder = new ImageDecoder({ data: new Uint8Array(data), type: "image/gif" });
                await decoder.tracks.ready;
                const list = [];
                for (let i = 0; i < decoder.tracks.selectedTrack!.frameCount; i++) {
                    const { image } = await decoder.decode({ frameIndex: i });
                    const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
                    const context = canvas.getContext("2d")!;
                    context.drawImage(image, 0, 0);
                    const rows = context.getImageData(0, 60, 120, 20).data.join();
                    list.push({ delay: Math.round(image.duration! / 1000), rows });
                    image.close();
                }
                return list;
            };
            const [x, y] = [await read(a!), await read(b!)];
            return x.map((f, i) => ({
                delay: f.delay,
                source: y[i]!.delay,
                changed: f.rows !== y[i]!.rows,
            }));
        },
        [out, source],
    );

test("a captioned GIF downloads as an animated GIF with the source timing and the caption", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await pick(page);
    await caption(page, "words");
    const download = page.waitForEvent("download");
    await menu(page, "download");
    const file = await download;
    expect(file.suggestedFilename()).toBe("meme.gif");
    const list = await frames(page, [...readFileSync((await file.path())!)], [...gif]);
    expect(list.map((f) => f.delay)).toEqual(gifDelays);
    expect(list.map((f) => f.source)).toEqual(gifDelays);
    expect(list.every((f) => f.changed)).toBe(true);
    expect(await mask(page)).toBe(
        bits("autoCopy", "manual", "downloadStarted", "exportedWithCaption"),
    );
});

test("a GIF without a caption downloads the original bytes", async ({ page }) => {
    await app(page, { clipboard: true });
    await pick(page);
    const download = page.waitForEvent("download");
    await menu(page, "download");
    expect(readFileSync((await (await download).path())!).equals(gif)).toBe(true);
    expect(await mask(page)).toBe(bits("autoCopy", "downloadStarted"));
});

test("without OffscreenCanvas and ImageDecoder, as in older Safari, a GIF still exports with its caption", async ({
    page,
}) => {
    await page.addInitScript(() => {
        Reflect.deleteProperty(window, "ImageDecoder");
        Reflect.deleteProperty(window, "OffscreenCanvas");
    });
    await app(page, { clipboard: true });
    await pick(page);
    await caption(page, "words");
    const download = page.waitForEvent("download");
    await menu(page, "download");
    const out = readFileSync((await (await download).path())!);
    expect(out.equals(gif)).toBe(false);
    expect(parseGif(Uint8Array.from(out).buffer).pieces.map((p) => p.delay)).toEqual(gifDelays);
    expect(await mask(page)).toBe(
        bits("autoCopy", "manual", "downloadStarted", "exportedWithCaption"),
    );
});

test("cancelling a GIF export leaves no file and no activity", async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    let hold = false;
    await app(page, {
        clipboard: true,
        image: async (route, i) => {
            if (hold && i === 1) await held;
            await route.fulfill({ contentType: "image/gif", body: gif }).catch(() => {});
        },
    });
    await pick(page);
    await caption(page, "words");
    hold = true;
    const downloads: unknown[] = [];
    const failed: string[] = [];
    page.on("download", (d) => downloads.push(d));
    page.on("requestfailed", (q) => failed.push(q.url()));
    const media = page.waitForRequest("**/fixture-1.png");
    await menu(page, "download");
    await media;
    await expect(page.locator("#snackbar-button")).toBeHidden();
    await expect(page.locator("#snackbar-status")).not.toContainText(COPY.en.flow.loading);
    const activity = mask(page);
    await expect.poll(() => failed.some((u) => u.includes("fixture-1"))).toBe(true);
    release();
    await expect(page.locator("#snackbar-alert")).toHaveText("");
    expect(downloads).toHaveLength(0);
    expect(await activity).toBe(bits("autoCopy", "manual"));
});

test("a GIF export shows the loader until the file is ready and a second tap does not restart it", async ({
    page,
}) => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    let hold = false;
    let fetched = 0;
    await app(page, {
        clipboard: true,
        image: async (route, i) => {
            if (hold && i === 1) {
                fetched++;
                await held;
            }
            await route.fulfill({ contentType: "image/gif", body: gif }).catch(() => {});
        },
    });
    await pick(page);
    await caption(page, "words");
    hold = true;
    const downloads: unknown[] = [];
    page.on("download", (d) => downloads.push(d));
    await menu(page, "download");
    await expect(gifCell(page)).toHaveAttribute("aria-busy", "true");
    await expect(gifCell(page).locator(".tile .ascii-loader")).toHaveCount(1);
    await gifCell(page).locator("[data-tool=download]").click();
    release();
    await expect(gifCell(page)).not.toHaveAttribute("aria-busy", /.*/);
    await expect(gifCell(page).locator(".tile .ascii-loader")).toHaveCount(0);
    await expect.poll(() => downloads.length).toBe(1);
    expect(fetched).toBe(1);
});

for (const share of ["ok", "abort"] as const)
    test(`a captioned GIF share that ${share === "ok" ? "completes reports the rendered caption" : "is aborted reports nothing"}`, async ({
        page,
    }) => {
        await app(page, { clipboard: true, share });
        await pick(page);
        await caption(page, "words");
        await menu(page, "send");
        await expect(page.locator("#snackbar-button")).toHaveText("Share");
        await page.locator("#snackbar-button").click();
        expect(await mask(page)).toBe(
            share === "ok"
                ? bits("autoCopy", "manual", "nativeShareCompleted", "exportedWithCaption")
                : bits("autoCopy", "manual"),
        );
    });

test("Edit removes the pending Share action and sends no share", async ({ page }) => {
    await app(page, { clipboard: true });
    const masks: number[][] = [];
    page.on(
        "request",
        (r) => r.url().endsWith("/api/activity") && masks.push(r.postDataJSON().masks),
    );
    await pick(page);
    await caption(page, "words");
    await menu(page, "send");
    await expect(page.locator("#snackbar-button")).toHaveText("Share");
    await page.locator("#edit").click();
    await expect(page.locator("#form")).toBeVisible();
    await expect(page.locator("#snackbar-button")).toBeHidden();
    await expect.poll(() => masks.length).toBeGreaterThan(0);
    expect(masks.flat().some((m) => m & (1 << ACTIVITY.nativeShareCompleted))).toBe(false);
});

const huge = Buffer.from(gif);
huge.writeUInt16LE(4000, 6);
huge.writeUInt16LE(4000, 8);

for (const [name, image] of [
    ["a GIF over the pixel ceiling", { contentType: "image/gif", body: huge }],
    ["a failed GIF fetch", undefined],
] as const)
    test(`${name} falls back to the original download and records no caption export`, async ({
        page,
    }) => {
        await app(page, {
            clipboard: true,
            image: (route, i) => {
                if (i !== 1) return route.fulfill({ contentType: "image/png", body: png });
                return image ? route.fulfill(image) : route.abort();
            },
        });
        await pick(page);
        await caption(page, "words");
        await menu(page, "download");
        await expect(page.locator("#snackbar-alert")).toHaveText("GIF captions are preview only.");
        await expect(gifCell(page).locator("[data-tool=link]")).toBeEnabled();
        if (image) {
            const download = page.waitForEvent("download");
            await page.locator("#snackbar-button").click();
            expect(readFileSync((await (await download).path())!).equals(huge)).toBe(true);
            expect(await mask(page)).toBe(bits("autoCopy", "manual", "downloadStarted"));
        } else expect(await mask(page)).toBe(bits("autoCopy", "manual"));
    });

const le = (n: number) => [n & 255, n >> 8];
const blocks = (data: number[]) =>
    Array.from({ length: Math.ceil(data.length / 255) }, (_, i) => {
        const part = data.slice(i * 255, i * 255 + 255);
        return [part.length, ...part];
    }).flat();
const raw = (pixels: number, color: number) => {
    const bits: number[] = [];
    const put = (code: number) => [0, 1, 2].forEach((b) => bits.push((code >> b) & 1));
    put(4);
    for (let i = 0; i < pixels; i++) {
        if (i && i % 2 === 0) put(4);
        put(color);
    }
    put(5);
    return Array.from({ length: Math.ceil(bits.length / 8) }, (_, i) =>
        bits.slice(i * 8, i * 8 + 8).reduce((n, bit, j) => n | (bit << j), 0),
    );
};
const frame = (dispose: number, delay: number, at: number, size: number, color: number) => [
    0x21,
    0xf9,
    4,
    dispose << 2,
    ...le(delay),
    0,
    0,
    0x2c,
    ...le(at),
    ...le(at),
    ...le(size),
    ...le(size),
    0,
    2,
    ...blocks(raw(size * size, color)),
    0,
];
const partial = Buffer.from([
    ...Buffer.from("GIF89a"),
    ...le(80),
    ...le(80),
    0x80,
    0,
    0,
    255,
    0,
    0,
    0,
    255,
    0,
    0x21,
    0xff,
    11,
    ...Buffer.from("NETSCAPE2.0"),
    3,
    1,
    3,
    0,
    0,
    ...frame(2, 10, 0, 80, 0),
    ...frame(1, 25, 20, 40, 1),
    0x3b,
]);

test("a partial frame keeps its uncovered pixel transparent with delays and loop count", async ({
    page,
}) => {
    await app(page, {
        clipboard: true,
        image: (route, i) =>
            route.fulfill(
                i === 1
                    ? { contentType: "image/gif", body: partial }
                    : { contentType: "image/png", body: png },
            ),
    });
    await pick(page);
    await caption(page, "words");
    const download = page.waitForEvent("download");
    await menu(page, "download");
    const out = [...readFileSync((await (await download).path())!)];
    const info = await page.evaluate(async (data) => {
        const decoder = new ImageDecoder({ data: new Uint8Array(data), type: "image/gif" });
        await decoder.tracks.ready;
        const { image } = await decoder.decode({ frameIndex: 1 });
        const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return {
            alpha: context.getImageData(0, 0, 1, 1).data[3],
            loop: decoder.tracks.selectedTrack!.repetitionCount,
            delay: Math.round(image.duration! / 1000),
        };
    }, out);
    expect(info).toEqual({ alpha: 0, loop: 3, delay: 250 });
});

test("a caption of wide letters is broken inside the image", async ({ page }) => {
    await app(page, { clipboard: true });
    await pick(page);
    await caption(page, "W".repeat(40));
    const download = page.waitForEvent("download");
    await menu(page, "download");
    const out = [...readFileSync((await (await download).path())!)];
    const same = await page.evaluate(
        async ([a, b]) => {
            const edges = async (data: number[]) => {
                const decoder = new ImageDecoder({ data: new Uint8Array(data), type: "image/gif" });
                await decoder.tracks.ready;
                const list: string[] = [];
                for (let i = 0; i < decoder.tracks.selectedTrack!.frameCount; i++) {
                    const { image } = await decoder.decode({ frameIndex: i });
                    const context = new OffscreenCanvas(120, 80).getContext("2d")!;
                    context.drawImage(image, 0, 0);
                    list.push(
                        [
                            context.getImageData(0, 0, 1, 80).data,
                            context.getImageData(119, 0, 1, 80).data,
                        ].join(),
                    );
                    image.close();
                }
                return list;
            };
            return JSON.stringify(await edges(a!)) === JSON.stringify(await edges(b!));
        },
        [out, [...gif]],
    );
    expect(same).toBe(true);
});

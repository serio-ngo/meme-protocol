import { readFileSync } from "node:fs";
import { expect, test, type Download, type Page } from "@playwright/test";
import { parseGif } from "../../src/ascii/gif.ts";
import { ASCII } from "../../src/lib/config.ts";
import { GLYPH } from "../../src/ascii/index.ts";
import { app, bits, cell, gif, gifDelays, logo, pick, png } from "./app.ts";

const STILL = "t1-0";
const GIF = "t1-1";
const width = ASCII.versions.asciiMono.cols * GLYPH.width * ASCII.scale;

const asciiChunks = (page: Page) => {
    const urls: string[] = [];
    page.on(
        "request",
        (r) => /\/ascii(?!-loader).*\.js$/.test(new URL(r.url()).pathname) && urls.push(r.url()),
    );
    return urls;
};

async function choose(page: Page, alt: string, version: string) {
    const item = cell(page, alt).locator(`[data-version=${version}]`);
    await expect(async () => {
        if (!(await item.isVisible()))
            await cell(page, alt).locator("[data-tool=versions]").click();
        await item.click({ timeout: 1000 });
    }).toPass();
    await expect(item).toHaveAttribute("aria-pressed", "true");
    await expect(cell(page, alt).locator(".versions")).toBeHidden();
    await expect(cell(page, alt).locator("[data-tool=ascii]")).toHaveAttribute(
        "aria-pressed",
        String(version !== "original"),
    );
}

async function download(page: Page, alt: string) {
    const menu = cell(page, alt).locator(".tools > .menu");
    let done: Download | undefined;
    await expect(async () => {
        if (!(await menu.isVisible())) await cell(page, alt).locator("[data-tool=share]").click();
        [done] = await Promise.all([
            page.waitForEvent("download", { timeout: 15_000 }),
            cell(page, alt).locator("[data-tool=download]").click({ timeout: 1000 }),
        ]);
    }).toPass();
    return { name: done!.suggestedFilename(), bytes: readFileSync((await done!.path())!) };
}

async function caption(page: Page, alt: string, text: string) {
    await cell(page, alt).locator("[data-tool=edit]").click();
    await cell(page, alt).locator(".caption-input").fill(text);
    await cell(page, alt).locator("[data-tool=done]").click();
}

const frames = (page: Page, bytes: Buffer, type: string) =>
    page.evaluate(
        async ([data, mime]) => {
            const decoder = new ImageDecoder({
                data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
                type: mime,
            });
            await decoder.tracks.ready;
            const list = [];
            for (let i = 0; i < decoder.tracks.selectedTrack!.frameCount; i++) {
                const { image } = await decoder.decode({ frameIndex: i });
                list.push({
                    width: image.displayWidth,
                    delay: Math.round((image.duration ?? 0) / 1000),
                });
                image.close();
            }
            return list;
        },
        [bytes.toString("base64"), type] as const,
    );

async function mask(page: Page) {
    const request = page.waitForRequest("**/api/activity");
    await page.locator("#edit").click();
    return (await request).postDataJSON().masks[0] as number;
}

test("#201 AC1 with Original the default flow is unchanged and loads no ASCII worker", async ({
    page,
}) => {
    const chunks = asciiChunks(page);
    await app(page, { clipboard: true });
    await pick(page, STILL);
    await expect(cell(page, STILL).locator("[data-tool=ascii]")).toHaveAttribute(
        "aria-pressed",
        "false",
    );
    await cell(page, STILL).locator("[data-tool=share]").click();
    await expect(cell(page, STILL).locator("[data-tool=link]")).toBeVisible();
    const file = await download(page, STILL);
    expect(file.name).toBe("meme.png");
    expect(file.bytes.equals(png)).toBe(true);
    expect(chunks).toEqual([]);
});

test("#201 AC2 a still shows ASCII mono, glow and colour in place and exports what the tile shows", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await pick(page, STILL);
    const img = cell(page, STILL).locator(".tile img");
    await choose(page, STILL, "asciiMono");
    await expect(img).toHaveAttribute("src", /^blob:/);
    await expect(cell(page, STILL).locator("[data-tool=link]")).toHaveAttribute("hidden", "");
    const mono = await download(page, STILL);
    expect(mono.name).toBe("meme.png");
    expect(mono.bytes.readUInt32BE(16)).toBe(width);
    await choose(page, STILL, "asciiColour");
    const tinted = await download(page, STILL);
    expect(tinted.bytes.equals(mono.bytes)).toBe(false);
    await choose(page, STILL, "asciiGlow");
    const colour = await download(page, STILL);
    expect(colour.bytes.equals(mono.bytes)).toBe(false);
    expect(colour.bytes.equals(tinted.bytes)).toBe(false);
    await caption(page, STILL, "words");
    const captioned = await download(page, STILL);
    expect(captioned.bytes.readUInt32BE(16)).toBe(width);
    expect(captioned.bytes.equals(colour.bytes)).toBe(false);
    for (const { bytes } of [mono, tinted, colour, captioned])
        expect((await logo(page, bytes, "image/png")).hits).toBeGreaterThan(50);
    await choose(page, STILL, "original");
    await expect(img).toHaveAttribute("src", "/fixture-0.png");
    await expect(cell(page, STILL).locator("[data-tool=link]")).not.toHaveAttribute("hidden");
    expect(await mask(page)).toBe(
        bits("autoCopy", "manual", "downloadStarted", "exportedWithCaption"),
    );
});

test("#201 AC3 a GIF in ASCII shows its first frame early and keeps frames, delays and the caption", async ({
    page,
}) => {
    test.setTimeout(60_000);
    await app(page, { clipboard: true });
    await pick(page, GIF);
    await page.evaluate((alt) => {
        const img = document.querySelector<HTMLImageElement>(`.tile img[alt="${alt}"]`)!;
        const seen: string[] = [];
        new MutationObserver(() => seen.push(img.src)).observe(img, { attributes: true });
        Object.assign(window, { seen });
    }, GIF);
    await choose(page, GIF, "asciiGlow");
    await expect
        .poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length), {
            timeout: 15_000,
        })
        .toBeGreaterThanOrEqual(2);
    const plain = await download(page, GIF);
    expect(plain.name).toBe("meme.gif");
    const list = await frames(page, plain.bytes, "image/gif");
    expect(list.map((f) => f.delay)).toEqual(gifDelays);
    expect(list.every((f) => f.width === width)).toBe(true);
    await caption(page, GIF, "words");
    const captioned = await download(page, GIF);
    expect((await frames(page, captioned.bytes, "image/gif")).map((f) => f.delay)).toEqual(
        gifDelays,
    );
    expect(captioned.bytes.equals(plain.bytes)).toBe(false);
    expect(captioned.bytes.equals(gif)).toBe(false);
    for (const { bytes } of [plain, captioned])
        expect((await logo(page, bytes, "image/gif")).hits).toBeGreaterThan(50);
});

test("without OffscreenCanvas and ImageDecoder, as in older Safari, a still and a GIF still turn into ASCII", async ({
    page,
}) => {
    await page.addInitScript(() => {
        Reflect.deleteProperty(window, "ImageDecoder");
        Reflect.deleteProperty(window, "OffscreenCanvas");
    });
    const { errors } = await app(page, { clipboard: true });
    await pick(page, GIF);
    for (const alt of [GIF, STILL]) {
        await cell(page, alt).locator("[data-tool=ascii]").click();
        await expect(cell(page, alt).locator(".tile img")).toHaveAttribute("src", /^blob:/);
    }
    const out = await download(page, GIF);
    expect(out.name).toBe("meme.gif");
    const parsed = parseGif(Uint8Array.from(out.bytes).buffer);
    expect(parsed.pieces.map((p) => p.delay)).toEqual(gifDelays);
    expect(parsed.width).toBe(width);
    const still = await download(page, STILL);
    expect(still.name).toBe("meme.png");
    expect((await logo(page, out.bytes, "image/gif")).hits).toBeGreaterThan(50);
    expect((await logo(page, still.bytes, "image/png")).hits).toBeGreaterThan(50);
    expect(errors).toEqual([]);
});

test("#203 the ASCII button shows ASCII colour on one click and the original on the next", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await pick(page, STILL);
    const toggle = cell(page, STILL).locator("[data-tool=ascii]");
    const img = cell(page, STILL).locator(".tile img");
    await expect(toggle).toHaveAccessibleName("ASCII");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(cell(page, STILL).locator("[data-version=asciiColour]")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await expect(img).toHaveAttribute("src", /^blob:/);
    const url = await img.getAttribute("src");
    expect((await download(page, STILL)).bytes.readUInt32BE(16)).toBe(width);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(img).toHaveAttribute("src", "/fixture-0.png");
    expect((await download(page, STILL)).bytes.equals(png)).toBe(true);
    await page.locator("#edit").click();
    await expect
        .poll(() =>
            page.evaluate(
                (u) =>
                    fetch(u!).then(
                        () => "kept",
                        () => "revoked",
                    ),
                url,
            ),
        )
        .toBe("revoked");
});

test("#203 the arrow lists every version and works by keyboard", async ({ page }) => {
    await app(page, { clipboard: true });
    await pick(page, STILL);
    const arrow = cell(page, STILL).locator("[data-tool=versions]");
    const menu = cell(page, STILL).locator(".versions");
    await expect(arrow).toHaveAccessibleName("Versions");
    await arrow.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("button")).toHaveText([
        "Original",
        "ASCII mono",
        "ASCII glow",
        "ASCII colour",
        "ASCII New Year",
    ]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("button", { name: "ASCII mono" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(arrow).toBeFocused();
    await expect(cell(page, STILL).locator("[data-tool=ascii]")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await expect(cell(page, STILL).locator(".tile img")).toHaveAttribute("src", /^blob:/);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Space");
    await expect(cell(page, STILL).locator(".tile img")).toHaveAttribute("src", "/fixture-0.png");
    await expect(cell(page, STILL).locator("[data-version=original]")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
});

test("#201 Share right after the first switch sends the ASCII file the tile shows", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await page.addInitScript(() =>
        Object.assign(navigator, {
            share: async ({ files }: { files: File[] }) =>
                Object.assign(window, {
                    shared: [...new Uint8Array(await files[0]!.arrayBuffer())],
                }),
        }),
    );
    await pick(page, STILL);
    await choose(page, STILL, "asciiMono");
    await cell(page, STILL).locator("[data-tool=share]").click();
    await cell(page, STILL).locator("[data-tool=send]").click();
    await expect
        .poll(() =>
            page.evaluate(() => (window as unknown as { shared?: number[] }).shared?.length),
        )
        .toBeGreaterThan(0);
    const shared = Buffer.from(
        await page.evaluate(() => (window as unknown as { shared: number[] }).shared),
    );
    expect(shared.equals(png)).toBe(false);
    expect((await frames(page, shared, "image/png"))[0]!.width).toBe(width);
});

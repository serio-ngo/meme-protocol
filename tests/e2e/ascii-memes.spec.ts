import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { GLYPH } from "../../src/ascii/index.ts";
import { ASCII, ASCII_STYLES } from "../../src/lib/config.ts";
import { app, cell, gif, png } from "./app.ts";

const width = ASCII_STYLES.classic.cols * GLYPH.width * ASCII.scale;
const drawing = `data:image/png;base64,${readFileSync(new URL("../../extension/icon-128.png", import.meta.url)).toString("base64")}`;
const mixes = (token: string) =>
    [0, 1, 2, 3].map((i) => ({
        asset_id: `${token}-${i}`,
        url: drawing,
        alt: `${token}-${i}`,
        mime: "image/png",
        caption: `ZAŻÓŁĆ ${i}`,
        version: i ? "asciiGlow" : "asciiGlowInvert",
    }));

async function download(page: Page, alt: string) {
    const file = page.waitForEvent("download");
    const menu = cell(page, alt).locator(".tools > .menu");
    if (!(await menu.isVisible())) await cell(page, alt).locator("[data-tool=share]").click();
    await cell(page, alt).locator("[data-tool=download]").click();
    const done = await file;
    return { name: done.suggestedFilename(), bytes: readFileSync((await done.path())!) };
}

const logo = (page: Page, bytes: Buffer, type: string) =>
    page.evaluate(
        async ([data, mime, { height, colour }]) => {
            const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
                type: mime,
            });
            const bmp = await createImageBitmap(blob);
            const canvas = new OffscreenCanvas(bmp.width, bmp.height);
            const context = canvas.getContext("2d")!;
            context.drawImage(bmp, 0, 0);
            const h = Math.round(bmp.width * height);
            const { data: px } = context.getImageData(
                bmp.width - h * 5,
                bmp.height - h * 2,
                h * 5,
                h * 2,
            );
            let hits = 0;
            for (let i = 0; i < px.length; i += 4)
                if ([0, 1, 2].every((c) => Math.abs(px[i + c]! - colour[c]!) < 24)) hits++;
            return { width: bmp.width, hits };
        },
        [bytes.toString("base64"), type, ASCII.logo] as const,
    );

async function choose(page: Page, alt: string, version: string) {
    await cell(page, alt).locator("[data-tool=versions]").click();
    await cell(page, alt).locator(`[data-version=${version}]`).click();
    await expect(cell(page, alt).locator(`[data-version=${version}]`)).toHaveAttribute(
        "aria-pressed",
        "true",
    );
}

test("#207 AC1 AC3 an ASCII mix round gives one set of four captioned mixes in their own glow mode, editable, with the serio logo", async ({
    page,
}) => {
    const { sent, errors } = await app(page, {
        clipboard: true,
        set: () => ({ options: mixes }),
    });
    await page.goto("/en/intent");
    await page.locator("[data-media=ascii]").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const img = cell(page, "t1-0").locator(".tile img");
    await expect(img).toHaveAttribute("src", /^blob:/);
    expect(sent.rounds[0]!.media).toBe("ascii");
    await expect(page.locator(".sets")).toBeHidden();
    await expect(page.locator(".cell")).toHaveCount(4);
    await expect(cell(page, "t1-0").locator(".watermark")).toBeHidden();
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    await expect(cell(page, "t1-0").locator("[data-tool=caption]")).toBeHidden();
    await cell(page, "t1-0").locator("[data-tool=versions]").click();
    const styles = cell(page, "t1-0").locator(".versions button:not([hidden])");
    await expect(styles).toHaveText(["AfterGlow", "AfterGlow + invert"]);
    await expect(cell(page, "t1-0").locator("[data-version=asciiGlowInvert]")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await page.keyboard.press("Escape");
    const classic = await download(page, "t1-0");
    expect(classic.name).toBe("meme.png");
    const stamped = await logo(page, classic.bytes, "image/png");
    expect(stamped.width).toBe(width);
    expect(stamped.hits).toBeGreaterThan(50);
    await choose(page, "t1-0", "asciiGlow");
    const ansi = await download(page, "t1-0");
    expect(ansi.bytes.equals(classic.bytes)).toBe(false);
    await cell(page, "t1-0").locator("[data-tool=edit]").click();
    await cell(page, "t1-0").locator(".caption-input").fill("NOWY PODPIS");
    await cell(page, "t1-0").locator("[data-tool=done]").click();
    await expect
        .poll(async () => (await download(page, "t1-0")).bytes.equals(ansi.bytes))
        .toBe(false);
    expect(errors).toEqual([]);
});

test("#204 AC4 the home button opens /ascii, which turns PNG, GIF, WebM and MP4 into files with the logo and sends nothing", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/en");
    await page.locator(".mode-link").click();
    await expect(page).toHaveURL(/\/en\/ascii$/);
    await page.waitForLoadState("networkidle");
    const requests: string[] = [];
    page.on("request", (r) => {
        const { pathname, protocol } = new URL(r.url());
        if (protocol.startsWith("http") && (r.method() !== "GET" || pathname.startsWith("/api")))
            requests.push(`${r.method()} ${pathname}`);
    });
    const videos = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 120;
        const context = canvas.getContext("2d")!;
        const record = (type: string) =>
            new Promise<string | null>((done) => {
                if (!MediaRecorder.isTypeSupported(type)) return done(null);
                const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: type });
                const parts: Blob[] = [];
                recorder.ondataavailable = (e) => parts.push(e.data);
                recorder.onstop = async () => {
                    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
                    done(btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")));
                };
                let n = 0;
                const tick = setInterval(() => {
                    context.fillStyle = `hsl(${(n += 30)} 80% 50%)`;
                    context.fillRect(0, 0, 160, 120);
                    context.fillStyle = "#fff";
                    context.fillRect(n % 160, 40, 40, 40);
                }, 50);
                recorder.start();
                setTimeout(() => (clearInterval(tick), recorder.stop()), 1200);
            });
        return { webm: await record("video/webm"), mp4: await record("video/mp4") };
    });
    const files = [
        { name: "still.png", mimeType: "image/png", buffer: png, out: "meme.png" },
        { name: "clip.gif", mimeType: "image/gif", buffer: gif, out: "meme.gif" },
        {
            name: "clip.webm",
            mimeType: "video/webm",
            buffer: Buffer.from(videos.webm!, "base64"),
            out: "meme.gif",
        },
        ...(videos.mp4
            ? [
                  {
                      name: "clip.mp4",
                      mimeType: "video/mp4",
                      buffer: Buffer.from(videos.mp4, "base64"),
                      out: "meme.gif",
                  },
              ]
            : []),
    ];
    expect(videos.webm).not.toBeNull();
    for (const { out, ...file } of files) {
        await page.locator("#file").setInputFiles(file);
        await expect(cell(page, file.name).locator(".tile img")).toHaveAttribute("src", /^blob:/, {
            timeout: 15_000,
        });
        const done = await download(page, file.name);
        expect(done.name, file.name).toBe(out);
        const stamped = await logo(
            page,
            done.bytes,
            out === "meme.png" ? "image/png" : "image/gif",
        );
        expect(stamped.hits, file.name).toBeGreaterThan(10);
        await expect(page.locator(".versions button:not([hidden])")).toHaveCount(2);
    }
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
});

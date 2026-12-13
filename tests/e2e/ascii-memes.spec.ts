import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { GLYPH } from "../../src/ascii/index.ts";
import { ASCII } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, cell, gif, png } from "./app.ts";

const width = ASCII.versions.afterGlow.cols * GLYPH.width * ASCII.scale;
const drawing = `data:image/png;base64,${readFileSync(new URL("../../extension/icon-128.png", import.meta.url)).toString("base64")}`;
const modules = (token: string) =>
    [0, 1, 2, 3].map((i) => ({
        asset_id: `${token}-${i}`,
        url: drawing,
        alt: `${token}-${i}`,
        mime: "image/png",
        caption: i === 2 ? "" : `ZAŻÓŁĆ ${i}`,
    }));

async function download(page: Page, target: Locator) {
    const file = page.waitForEvent("download");
    if (!(await target.locator(".tools > .menu").isVisible()))
        await target.locator("[data-tool=share]").click();
    await target.locator("[data-tool=download]").click();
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
            return { width: bmp.width, height: bmp.height, hits };
        },
        [bytes.toString("base64"), type, ASCII.logo] as const,
    );

async function open(page: Page, path: string, joined = true) {
    const { errors } = await app(page, { clipboard: true, set: () => ({ options: modules }) });
    await page.goto(path);
    await page.locator("[data-media=ascii]").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const lead = cell(page, "t1-0");
    await expect(lead.locator(".tile img")).toHaveAttribute("src", /^blob:/, {
        timeout: 15_000,
    });
    await lead.locator(".tile").press("Enter");
    const join = cell(page, "t1-1").locator("[data-tool=join]");
    if (joined) await join.click();
    return { errors, lead, join, pair: page.locator("#options .cell").first() };
}

const ratio = async (page: Page, pair: Locator) => {
    const { bytes } = await download(page, pair);
    const { width, height } = await logo(page, bytes, "image/png");
    return height / width;
};

test("#208 AC2 AC3 AC4 ASCII rounds show captioned square modules in AfterGlow; the pick joins another module right or below, with one logo", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { sent, errors } = await app(page, {
        clipboard: true,
        set: () => ({ options: modules }),
    });
    await page.goto("/en/intent");
    await page.locator("[data-media=ascii]").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const lead = cell(page, "t1-0");
    await expect(lead.locator(".tile img")).toHaveAttribute("src", /^blob:/, {
        timeout: 15_000,
    });
    await expect(lead.locator(".backdrop")).not.toHaveAttribute("src");
    expect(sent.rounds[0]!.media).toBe("ascii");
    await expect(page.locator(".sets")).toBeVisible();
    await expect(page.locator("#options .cell")).toHaveCount(4);
    await lead.locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    await expect(lead.locator("[data-tool=caption]")).toBeHidden();
    await expect(lead.locator("[data-tool=join]")).toBeHidden();
    await expect(lead.locator("[data-tool=move]")).toBeHidden();
    await lead.locator("[data-tool=versions]").click();
    await expect(lead.locator(".versions button:not([hidden])")).toHaveText([
        "AfterGlow",
        "AfterGlow + invert",
    ]);
    await expect(lead.locator("[data-version=afterGlow]")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    const single = await download(page, lead);
    expect(single.name).toBe("meme.png");
    const square = await logo(page, single.bytes, "image/png");
    expect(square.width).toBe(width);
    expect(square.height / square.width).toBeCloseTo(1, 1);
    expect(square.hits).toBeGreaterThan(50);

    const join = cell(page, "t1-1").locator("[data-tool=join]");
    await join.click();
    await expect(join).toHaveAttribute("aria-pressed", "true");
    const pair = page.locator("#options .cell").first();
    await expect(pair.locator(".tile img")).toHaveAttribute("alt", "t1-0 | t1-1");
    await expect(pair.locator("[data-tool=move]")).toBeVisible();
    const side = await download(page, pair);
    const right = await logo(page, side.bytes, "image/png");
    expect(right.height / right.width).toBeCloseTo(0.5, 1);
    expect(right.hits).toBeGreaterThan(50);

    await cell(page, "t1-1").locator("[data-tool=edit]").click();
    await cell(page, "t1-1").locator(".caption-input").fill("NOWY PODPIS");
    await cell(page, "t1-1").locator("[data-tool=done]").click();
    await expect
        .poll(async () => (await download(page, pair)).bytes.equals(side.bytes), {
            timeout: 15_000,
        })
        .toBe(false);
    await join.click();
    await expect(join).toHaveAttribute("aria-pressed", "false");
    await expect(pair.locator("[data-tool=move]")).toBeHidden();
    await expect(lead.locator(".tile img")).toHaveAttribute("alt", "t1-0");
    expect((await download(page, lead)).bytes.equals(single.bytes)).toBe(true);
    expect(errors).toEqual([]);
});

test("swapping a joined ASCII double reverses the order of its memes and keeps its orientation", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { errors, pair } = await open(page, "/en/intent");
    const img = pair.locator(".tile img");
    await expect(img).toHaveAttribute("alt", "t1-0 | t1-1");
    const side = await download(page, pair);
    await pair.locator("[data-tool=move]").click();
    const swapped = await download(page, pair);
    const swappedLogo = await logo(page, swapped.bytes, "image/png");
    expect(swappedLogo.height / swappedLogo.width).toBeCloseTo(0.5, 1);
    expect(swapped.bytes.equals(side.bytes)).toBe(false);
    await expect(img).toHaveAttribute("alt", "t1-1 | t1-0");
    await pair.locator("[data-tool=move]").click();
    expect((await download(page, pair)).bytes.equals(side.bytes)).toBe(true);
    await expect(img).toHaveAttribute("alt", "t1-0 | t1-1");
    expect(errors).toEqual([]);
});

test("turning a joined ASCII double switches between side by side and stacked and keeps the order", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { errors, pair } = await open(page, "/en/intent");
    const img = pair.locator(".tile img");
    const side = await download(page, pair);
    await pair.locator("[data-tool=turn]").click();
    expect(await ratio(page, pair)).toBeCloseTo(2, 1);
    await expect(img).toHaveAttribute("alt", "t1-0 | t1-1");
    await pair.locator("[data-tool=turn]").click();
    expect((await download(page, pair)).bytes.equals(side.bytes)).toBe(true);
    await pair.locator("[data-tool=move]").click();
    await expect(img).toHaveAttribute("alt", "t1-1 | t1-0");
    await pair.locator("[data-tool=turn]").click();
    expect(await ratio(page, pair)).toBeCloseTo(2, 1);
    await expect(img).toHaveAttribute("alt", "t1-1 | t1-0");
    expect(errors).toEqual([]);
});

test("the swap and turn buttons appear only on a joined double and carry their labels in both languages", async ({
    page,
}) => {
    test.setTimeout(60_000);
    for (const [path, move, turn] of [
        ["/en/intent", "Move", "Turn"],
        ["/intent", "Przesuń", "Obróć"],
    ] as const) {
        const tab = await page.context().newPage();
        const { lead, join, pair } = await open(tab, path, false);
        await expect(lead.locator("[data-tool=move]")).toBeHidden();
        await expect(lead.locator("[data-tool=turn]")).toBeHidden();
        await join.click();
        await expect(pair.locator(".round[data-tool=move]")).toBeVisible();
        await expect(pair.locator(".round[data-tool=turn]")).toBeVisible();
        await expect(pair.locator("[data-tool=move]")).toHaveAccessibleName(move);
        await expect(pair.locator("[data-tool=turn]")).toHaveAccessibleName(turn);
        await tab.close();
    }
});

test("#204 AC4 the home button opens /ascii, which turns PNG, GIF, WebM and MP4 into files with the logo and sends nothing", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/en");
    await page.locator(".ascii-link").click();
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
        const done = await download(page, cell(page, file.name));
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

test("#208 /ascii refuses a very tall picture at once instead of hanging", async ({ page }) => {
    await page.goto("/en/ascii");
    const tall = await page.evaluate(async () => {
        const canvas = new OffscreenCanvas(4, 6000);
        canvas.getContext("2d")!.fillRect(0, 0, 4, 6000);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
    });
    await page.locator("#file").setInputFiles({
        name: "tall.png",
        mimeType: "image/png",
        buffer: Buffer.from(tall, "base64"),
    });
    await expect(page.locator("#snackbar-alert")).toHaveText(COPY.en.flow.retry, {
        timeout: 5_000,
    });
});

function blankPng(side: number) {
    const chunk = (type: string, data: Buffer) => {
        const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
        const size = Buffer.alloc(4);
        const sum = Buffer.alloc(4);
        size.writeUInt32BE(data.length);
        sum.writeUInt32BE(crc32(body));
        return Buffer.concat([size, body, sum]);
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(side, 0);
    head.writeUInt32BE(side, 4);
    head[8] = 1;
    const row = Buffer.alloc(1 + Math.ceil(side / 8));
    const pixels = deflateSync(Buffer.concat(Array.from({ length: side }, () => row)));
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", head),
        chunk("IDAT", pixels),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

test("#208 /ascii refuses a 400-megapixel still before any worker decodes it", async ({ page }) => {
    await page.goto("/en/ascii");
    const workers: string[] = [];
    page.on("worker", (w) => workers.push(w.url()));
    await page.locator("#file").setInputFiles({
        name: "huge.png",
        mimeType: "image/png",
        buffer: blankPng(20_000),
    });
    await expect(page.locator("#snackbar-alert")).toHaveText(COPY.en.flow.retry, {
        timeout: 5_000,
    });
    expect(workers).toEqual([]);
});

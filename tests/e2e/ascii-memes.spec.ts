import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { GLYPH } from "../../src/ascii/index.ts";
import { ASCII } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, cell, gif, logo, png } from "./app.ts";

const width = ASCII.versions.afterGlow.cols * GLYPH.width * ASCII.scale;
const drawing = `data:image/png;base64,${readFileSync(new URL("../../extension/icon-128.png", import.meta.url)).toString("base64")}`;
const module = (token: string, i: number) => ({
    asset_id: `${token}-${i}`,
    url: drawing,
    alt: `${token}-${i}`,
    mime: "image/png",
    caption: i === 2 ? "" : `ZAŻÓŁĆ ${i}`,
});
const modules = (token: string) =>
    [0, 1, 2, 3].map((i) => ({
        ...module(token, i),
        ...(i > 1 ? { join: module(token, i + 2) } : {}),
    }));

async function download(page: Page, target: Locator) {
    const file = page.waitForEvent("download");
    if (!(await target.locator(".tools > .menu").isVisible()))
        await target.locator("[data-tool=share]").click();
    await target.locator("[data-tool=download]").click();
    const done = await file;
    return { name: done.suggestedFilename(), bytes: readFileSync((await done.path())!) };
}

async function open(page: Page, path: string, pick = true) {
    const opened = await app(page, { clipboard: true, set: () => ({ options: modules }) });
    await page.goto(path);
    await page.locator("[data-media=ascii]").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const pair = cell(page, "t1-2 | t1-4");
    await expect(pair.locator(".tile img")).toHaveAttribute("src", /^blob:/, {
        timeout: 15_000,
    });
    if (pick) {
        await pair.locator(".tile").press("Enter");
        await expect(page.locator("#atypical")).toBeVisible();
    }
    return { ...opened, pair, lead: page.locator("#options .cell").first() };
}

const ratio = async (page: Page, pair: Locator) => {
    const { bytes } = await download(page, pair);
    const { width, height } = await logo(page, bytes, "image/png");
    return height / width;
};

const kept = (page: Page, key: "__copied" | "__shared") =>
    page.evaluate(async (key) => {
        const blob = (window as unknown as Record<string, Blob>)[key]!;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
    }, key);

test("ops#210 AC1 AC3 an ASCII set shows 2 single and 2 double tiles from 6 different memes; copy, download and share deliver the double with one logo", async ({
    page,
}) => {
    test.setTimeout(90_000);
    const { sent, errors, pair } = await open(page, "/en/intent", false);
    expect(sent.rounds[0]!.media).toBe("ascii");
    await expect(page.locator(".sets")).toBeVisible();
    const alts = page.locator("#options .cell .tile img");
    await expect(alts).toHaveCount(4);
    expect(
        (await alts.evaluateAll((imgs) => imgs.map((i) => i.getAttribute("alt")))).sort(),
    ).toEqual(["t1-0", "t1-1", "t1-2 | t1-4", "t1-3 | t1-5"]);
    const single = cell(page, "t1-0");
    await expect(single.locator(".tile img")).toHaveAttribute("src", /^blob:/, {
        timeout: 15_000,
    });
    await pair.locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    const lead = page.locator("#options .cell").first();
    await expect(lead.locator(".tile img")).toHaveAttribute("alt", "t1-2 | t1-4");
    await expect(lead.locator("[data-tool=join]")).toHaveCount(0);
    await expect(lead.locator("[data-tool=caption]")).toBeHidden();
    await lead.locator("[data-tool=versions]").click();
    await expect(lead.locator(".versions button:not([hidden])")).toHaveText([
        "AfterGlow",
        "AfterGlow + invert",
    ]);
    await expect(lead.locator("[data-version=afterGlow]")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");

    const one = await download(page, single);
    expect(one.name).toBe("meme.png");
    const square = await logo(page, one.bytes, "image/png");
    expect(square.width).toBe(width);
    expect(square.height / square.width).toBeCloseTo(1, 1);
    expect(square.hits).toBeGreaterThan(50);

    const two = await download(page, lead);
    const side = await logo(page, two.bytes, "image/png");
    expect(side.height / side.width).toBeCloseTo(0.5, 1);
    expect(side.hits).toBeGreaterThan(50);
    expect(side.hits).toBeLessThan(square.hits * 1.5);

    await lead.locator("[data-tool=copy]").click();
    await expect.poll(() => page.evaluate(() => "__copied" in window)).toBe(true);
    expect(Buffer.from(await kept(page, "__copied"), "base64").equals(two.bytes)).toBe(true);
    await lead.locator("[data-tool=share]").click();
    await lead.locator("[data-tool=send]").click();
    await expect.poll(() => page.evaluate(() => "__shared" in window)).toBe(true);
    expect(Buffer.from(await kept(page, "__shared"), "base64").equals(two.bytes)).toBe(true);
    expect(errors).toEqual([]);
});

test("ops#210 swapping an ASCII double reverses the order of its memes and keeps its orientation", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { errors, lead } = await open(page, "/en/intent");
    const img = lead.locator(".tile img");
    await expect(img).toHaveAttribute("alt", "t1-2 | t1-4");
    const side = await download(page, lead);
    await lead.locator("[data-tool=move]").click();
    const swapped = await download(page, lead);
    const swappedLogo = await logo(page, swapped.bytes, "image/png");
    expect(swappedLogo.height / swappedLogo.width).toBeCloseTo(0.5, 1);
    expect(swapped.bytes.equals(side.bytes)).toBe(false);
    await expect(img).toHaveAttribute("alt", "t1-4 | t1-2");
    await lead.locator("[data-tool=move]").click();
    expect((await download(page, lead)).bytes.equals(side.bytes)).toBe(true);
    await expect(img).toHaveAttribute("alt", "t1-2 | t1-4");
    expect(errors).toEqual([]);
});

test("editing an ASCII double changes the caption of each square in its place, swapped or stacked", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { errors, lead } = await open(page, "/en/intent");
    const inputs = lead.locator(".caption-input");
    const edit = lead.locator("[data-tool=edit]");
    const before = await download(page, lead);
    await edit.click();
    await expect(inputs).toHaveCount(2);
    await expect(inputs.nth(0)).toHaveValue("");
    await expect(inputs.nth(1)).toHaveValue("ZAŻÓŁĆ 4");
    const [a, b] = [await inputs.nth(0).boundingBox(), await inputs.nth(1).boundingBox()];
    expect(a!.x + a!.width).toBeLessThan(b!.x);
    await inputs.nth(0).fill("first");
    await inputs.nth(1).fill("second");
    await lead.locator("[data-tool=done]").click();
    const after = await download(page, lead);
    expect(after.bytes.equals(before.bytes)).toBe(false);
    await lead.locator("[data-tool=move]").click();
    await lead.locator("[data-tool=turn]").click();
    await edit.click();
    await expect(inputs.nth(0)).toHaveValue("second");
    await expect(inputs.nth(1)).toHaveValue("first");
    const [c, d] = [await inputs.nth(0).boundingBox(), await inputs.nth(1).boundingBox()];
    expect(c!.y + c!.height).toBeLessThan(d!.y);
    await inputs.nth(1).fill("dropped");
    await page.keyboard.press("Escape");
    await edit.click();
    await expect(inputs.nth(1)).toHaveValue("first");
    expect(errors).toEqual([]);
});

test("every ASCII tile covers itself with the serio logo until the meme is uncovered", async ({
    page,
}) => {
    await app(page, { clipboard: true, set: () => ({ options: modules }) });
    await page.goto("/en/intent");
    await page.locator("[data-media=ascii]").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const loaders = page.locator("#options .ascii-loader");
    await expect(loaders).toHaveCount(4);
    await expect(loaders).toHaveCount(0, { timeout: 15_000 });
    for (const img of await page.locator("#options .tile img").all())
        await expect(img).toHaveAttribute("src", /^blob:/);
});

test("a new upload replaces a video that is still converting, with no false error and no endless loader", async ({
    page,
}) => {
    const { errors } = await app(page);
    await page.addInitScript(() =>
        Object.defineProperty(HTMLMediaElement.prototype, "onloadeddata", { set() {} }),
    );
    await page.goto("/en/ascii");
    await page.locator("#file").setInputFiles({
        name: "stuck.webm",
        mimeType: "video/webm",
        buffer: Buffer.from("1a45dfa3", "hex"),
    });
    await expect(page.locator(".ascii-loader")).toHaveCount(1);
    await page.locator("#file").setInputFiles({
        name: "still.png",
        mimeType: "image/png",
        buffer: png,
    });
    const img = cell(page, "still.png").locator(".tile img");
    await expect(img).toHaveAttribute("src", /^blob:/, { timeout: 15_000 });
    await expect(page.locator(".ascii-loader")).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator("#snackbar-alert")).toHaveText("");
    expect(errors).toEqual([]);
});

test("ops#210 turning an ASCII double switches between side by side and stacked and keeps the order", async ({
    page,
}) => {
    test.setTimeout(60_000);
    const { errors, lead } = await open(page, "/en/intent");
    const img = lead.locator(".tile img");
    const side = await download(page, lead);
    await lead.locator("[data-tool=turn]").click();
    expect(await ratio(page, lead)).toBeCloseTo(2, 1);
    await expect(img).toHaveAttribute("alt", "t1-2 | t1-4");
    await lead.locator("[data-tool=turn]").click();
    expect((await download(page, lead)).bytes.equals(side.bytes)).toBe(true);
    await lead.locator("[data-tool=move]").click();
    await expect(img).toHaveAttribute("alt", "t1-4 | t1-2");
    await lead.locator("[data-tool=turn]").click();
    expect(await ratio(page, lead)).toBeCloseTo(2, 1);
    await expect(img).toHaveAttribute("alt", "t1-4 | t1-2");
    expect(errors).toEqual([]);
});

test("ops#210 the swap and turn buttons appear only on the doubles and carry their labels in both languages", async ({
    page,
}) => {
    test.setTimeout(60_000);
    for (const [path, move, turn] of [
        ["/en/intent", "Move", "Turn"],
        ["/intent", "Przesuń", "Obróć"],
    ] as const) {
        const tab = await page.context().newPage();
        await open(tab, path);
        for (const alt of ["t1-0", "t1-1"]) {
            await expect(cell(tab, alt).locator("[data-tool=move]")).toBeHidden();
            await expect(cell(tab, alt).locator("[data-tool=turn]")).toBeHidden();
        }
        for (const alt of ["t1-2 | t1-4", "t1-3 | t1-5"]) {
            await expect(cell(tab, alt).locator(".round[data-tool=move]")).toBeVisible();
            await expect(cell(tab, alt).locator(".round[data-tool=turn]")).toBeVisible();
            await expect(cell(tab, alt).locator("[data-tool=move]")).toHaveAccessibleName(move);
            await expect(cell(tab, alt).locator("[data-tool=turn]")).toHaveAccessibleName(turn);
        }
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
        const record = (type: string): Promise<string | null> =>
            new Promise<string | null>((done) => {
                if (!MediaRecorder.isTypeSupported(type)) return done(null);
                const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: type });
                const parts: Blob[] = [];
                recorder.ondataavailable = (e) => parts.push(e.data);
                recorder.onstop = async () => {
                    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
                    if (bytes.length < 1_000) return done(await record(type));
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

const steps = {
    en: ["Choose a file", "Choose a style", "Download or share"],
    pl: ["Wybierz plik", "Wybierz styl", "Pobierz lub udostępnij"],
};

const colourful = (page: Page) =>
    page.evaluate(async () => {
        const canvas = new OffscreenCanvas(60, 60);
        const context = canvas.getContext("2d")!;
        ["#f00", "#0f0", "#00f", "#ff0"].forEach((c, i) => {
            context.fillStyle = c;
            context.fillRect((i % 2) * 30, Math.floor(i / 2) * 30, 30, 30);
        });
        const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
        return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
    });

const hues = (page: Page, bytes: Buffer) =>
    page.evaluate(async (data) => {
        const bmp = await createImageBitmap(
            new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]),
        );
        const context = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!;
        context.drawImage(bmp, 0, 0);
        const { data: px } = context.getImageData(0, 0, bmp.width, bmp.height);
        let n = 0;
        for (let i = 0; i < px.length; i += 4)
            if (
                Math.max(px[i]!, px[i + 1]!, px[i + 2]!) -
                    Math.min(px[i]!, px[i + 1]!, px[i + 2]!) >
                40
            )
                n++;
        return n;
    }, bytes.toString("base64"));

test("the ASCII page explains its three steps and the device notice in a row on desktop and a column on a phone", async ({
    page,
}) => {
    for (const [lang, path] of [
        ["en", "/en/ascii"],
        ["pl", "/ascii"],
    ] as const) {
        for (const [width, row] of [
            [1280, true],
            [375, false],
        ] as const) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto(path);
            const items = page.getByRole("main").locator("ol > li");
            await expect(items).toHaveText(steps[lang]);
            const boxes = await items.evaluateAll((l) =>
                l.map((e) => e.getBoundingClientRect().toJSON()),
            );
            for (const [i, b] of boxes.entries()) {
                if (!i) continue;
                if (row) expect(b.y).toBeCloseTo(boxes[0].y, 0);
                else expect(b.y).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
            }
            await expect(
                page.getByText(COPY[lang].asciiPage.description, { exact: true }),
            ).toBeVisible();
        }
    }
});

test("the ASCII page picks a file with an accent button and still accepts a file dropped anywhere or pasted", async ({
    page,
}) => {
    page.on("filechooser", () => {});
    await page.goto("/en/ascii");
    const button = page
        .getByRole("button", { name: COPY.en.asciiPage.pick, exact: true })
        .and(page.locator("button"));
    await expect(async () => {
        await page.keyboard.press("Tab");
        await expect(button).toBeFocused({ timeout: 200 });
    }).toPass({ timeout: 5_000 });
    const [accent, onAccent] = await page.evaluate(() => {
        const e = document.body.appendChild(document.createElement("i"));
        e.style.background = "var(--accent)";
        e.style.color = "var(--on-accent)";
        const out = getComputedStyle(e);
        const colours = [out.backgroundColor, out.color];
        e.remove();
        return colours;
    });
    await expect(button).toHaveCSS("background-color", accent!);
    await expect(button).toHaveCSS("color", onAccent!);
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Enter");
    await (await chooser).setFiles({ name: "a.png", mimeType: "image/png", buffer: png });
    const tile = page.locator(".cell .tile img");
    await expect(tile).toHaveAttribute("src", /^blob:/);
    await page.goto("/en/ascii");
    const bytes = await colourful(page);
    const send = (type: string) =>
        page.evaluate(
            ([data, kind]) => {
                const transfer = new DataTransfer();
                transfer.items.add(
                    new File([Uint8Array.from(atob(data!), (c) => c.charCodeAt(0))], "b.png", {
                        type: "image/png",
                    }),
                );
                const target = kind === "drop" ? document.body : document;
                const event =
                    kind === "drop"
                        ? new DragEvent("drop", { dataTransfer: transfer, bubbles: true })
                        : new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true });
                target.dispatchEvent(event);
            },
            [bytes, type],
        );
    await send("drop");
    await expect(tile).toHaveAttribute("src", /^blob:/);
    await page.goto("/en/ascii");
    await send("paste");
    await expect(tile).toHaveAttribute("src", /^blob:/);
});

test("an upload on the ASCII page offers natural colours next to AfterGlow and copy and download deliver the coloured file", async ({
    page,
}) => {
    test.setTimeout(60_000);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
            value: {
                write: async (items: ClipboardItem[]) => {
                    const blob = await items[0]!.getType("image/png");
                    const bytes = new Uint8Array(await blob.arrayBuffer());
                    (window as unknown as { copied: string }).copied = btoa(
                        Array.from(bytes, (b) => String.fromCharCode(b)).join(""),
                    );
                },
                writeText: async () => {},
            },
        });
    });
    await page.goto("/en/ascii");
    await page.locator("#file").setInputFiles({
        name: "c.png",
        mimeType: "image/png",
        buffer: Buffer.from(await colourful(page), "base64"),
    });
    const upload = page.locator(".cell").first();
    const img = upload.locator(".tile img");
    await expect(img).toHaveAttribute("src", /^blob:/);
    await upload.locator("[data-tool=versions]").click();
    const shown = upload.locator(".versions button:not([hidden])");
    const { flow } = COPY.en;
    await expect(shown).toHaveText([flow.asciiColour, flow.afterGlow, flow.asciiGlowInvert]);
    await expect(upload.locator("[data-version=afterGlow]")).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await page.keyboard.press("Escape");
    const glow = await download(page, upload);
    await upload.locator("[data-tool=versions]").click();
    await upload.locator("[data-version=asciiColour]").click();
    await expect(img).toHaveAttribute("src", /^blob:/);
    const file = await download(page, upload);
    expect(file.name).toBe("meme.png");
    expect(file.bytes.equals(glow.bytes)).toBe(false);
    expect(await hues(page, file.bytes)).toBeGreaterThan(100);
    await upload.locator("[data-tool=copy]").click();
    const copied = await page.waitForFunction(
        () => (window as unknown as { copied?: string }).copied,
    );
    const got = Buffer.from((await copied.jsonValue()) as string, "base64");
    expect(got.equals(glow.bytes)).toBe(false);
    expect(await hues(page, got)).toBeGreaterThan(100);
});

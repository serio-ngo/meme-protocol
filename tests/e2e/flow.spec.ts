import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { app, cell, gif, option, pick, png, tool } from "./app.ts";

test("pad, answers, caption, media, sets cancelled by Edit and language", async ({ page }) => {
    await page.addInitScript(() => {
        Object.assign(window, {
            seedAnswer: Storage.prototype.setItem.bind(localStorage, "meme:local-answer", "yes"),
        });
        Storage.prototype.removeItem = () => {
            throw Error("Storage disabled");
        };
        Storage.prototype.setItem = () => {
            throw Error("Storage disabled");
        };
    });
    let answer = 200;
    let bad = false;
    const { sent, errors } = await app(page, {
        pick: 1,
        image: (route) =>
            route.fulfill(
                bad
                    ? { contentType: "text/html", body: "Not an image" }
                    : { contentType: "image/png", body: png },
            ),
        set: (i) => (i ? new Promise(() => {}) : undefined),
        answers: () => answer,
    });
    const q = page.locator.bind(page);
    await page.goto("/en");
    await expect(q("#submit")).toBeEnabled();
    await expect(q("#text")).toHaveValue("");
    const pad = (await q("#pad").boundingBox())!;
    await q("#pad").tap({ position: { x: pad.width * 0.8, y: pad.height / 2 } });
    await expect(q("#choices")).toBeVisible();
    expect(sent.rounds).toHaveLength(1);
    expect((sent.rounds[0]!.emotion as { joy: number }).joy).toBeGreaterThan(0);
    await q(".tile").first().press("Enter");
    await expect(q("#atypical")).toBeVisible();
    await expect(cell(page, "t1-1")).toHaveAttribute("data-mark", "human");
    await expect(q("#snackbar-button")).toHaveText("Copy link");
    await q("[data-atypical=yes]").click();
    await expect(q("[data-atypical=yes]")).toHaveAttribute("aria-pressed", "true");

    await page.evaluate(() => (window as unknown as { seedAnswer: () => void }).seedAnswer());
    await q("#forget-answer").click();
    await expect(q("#forget-answer")).toBeHidden();
    await expect(q("#snackbar-alert")).toContainText("only in this tab");
    const mine = cell(page, "t1-1");
    await mine.locator("[data-tool=edit]").click();
    await mine.locator(".caption-input").fill("Good call");
    await mine.locator("[data-tool=done]").click();
    await expect(mine.locator(".caption")).toHaveText("Good call");
    await q("[data-tool=share]").first().click();
    await page.keyboard.press("Escape");
    await tool(page, "t1-1", "link");
    await expect(q("#snackbar-alert")).toHaveText("Copy failed");
    bad = true;
    const downloads: unknown[] = [];
    page.on("download", (d) => downloads.push(d));
    await tool(page, "t1-1", "download");
    await expect(q("#snackbar-alert")).toHaveText("GIF captions are preview only.");
    expect(downloads).toHaveLength(0);

    await q("#edit").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => sent.aborts).toBe(1);
    await expect(q("#form")).toBeVisible();
    expect(await q("#form").evaluate((el) => (el as HTMLElement).inert)).toBe(false);
    await expect(q("#loader")).toBeHidden();
    await expect(q("#snackbar-alert")).toHaveText("");
    await q("#text").fill("second round");
    await q("#submit").click();
    await expect(q("#choices")).toBeVisible();
    await q(".tile").first().press("Enter");
    await expect(q("#atypical")).toBeVisible();
    expect(sent.choices).toHaveLength(2);
    expect(sent.choices.at(-1)).not.toHaveProperty("atypical");
    await expect(q("[data-atypical=yes]")).toHaveAttribute("aria-pressed", "false");
    answer = 410;
    await q("[data-atypical=yes]").click();
    await expect(q("#snackbar-alert")).toHaveText("Round expired");
    await page.goto("/terms#research");
    await q('header [data-language="en"]').click();
    await expect(page).toHaveURL(/\/en\/terms#research$/);
    expect(errors).toEqual([]);
});

test("a successful copy replaces the already-picked notice", async ({ page }) => {
    await app(page, { clipboard: true, pick: 2 });
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await page.locator(".tile").first().press("Enter");
    await expect(page.locator("#snackbar-status")).toHaveText(/already has a choice/);
    await tool(page, "t1-2", "link");
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
});

test("dictation sends the text shown and stops changing the box after sending", async ({
    page,
}) => {
    await page.addInitScript(() => {
        class Fake {
            onresult: ((e: unknown) => void) | null = null;
            onend: (() => void) | null = null;
            start() {
                Object.assign(window, { ear: this });
            }
            stop() {
                setTimeout(() => this.onend?.(), 0);
            }
        }
        Object.assign(window, {
            SpeechRecognition: Fake,
            say: (text: string, isFinal: boolean) =>
                (window as unknown as { ear: Fake }).ear.onresult?.({
                    results: [Object.assign([{ transcript: text }], { isFinal })],
                }),
        });
    });
    const { sent } = await app(page);
    await page.goto("/en");
    await page.locator("#dictate").click();
    const say = (text: string, final: boolean) =>
        page.evaluate(
            ([t, f]) => (window as unknown as { say: (t: string, f: boolean) => void }).say(t, f),
            [text, final] as const,
        );
    await say("thanks for the help", false);
    await page.locator("#submit").click();
    await say("thanks for the help today", true);
    await expect(page.locator("#choices")).toBeVisible();
    expect(sent.rounds[0]!.text).toBe("thanks for the help");
    await page.locator("#edit").click();
    await expect(page.locator("#text")).toHaveValue("thanks for the help");
});

test("the share menu ignores late scroll events, closes when the page moves and reopens", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await pick(page, "t1-0");
    const share = cell(page, "t1-2").locator("[data-tool=share]");
    const menu = page.locator(".menu:popover-open");
    await share.click();
    await expect(menu).toHaveAttribute("style", /top/);
    await page.evaluate(() => dispatchEvent(new Event("scroll")));
    await expect(menu).toBeVisible();
    await page.evaluate(() => scrollBy(0, 50));
    await expect(menu).toHaveCount(0);
    await share.evaluate((button: HTMLButtonElement) => {
        scrollBy(0, 50);
        button.click();
        dispatchEvent(new Event("scroll"));
    });
    await expect(menu).toBeVisible();
});

test("copy and download accept an image served as image/jpg", async ({ page }) => {
    await app(page, {
        clipboard: true,
        mime: () => "image/jpeg",
        image: (route) => route.fulfill({ contentType: "image/jpg", body: png }),
    });
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await page.locator(".tile").first().press("Enter");
    await tool(page, "t1-2", "copy");
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    const download = page.waitForEvent("download");
    await tool(page, "t1-2", "download");
    await download;
});

test("GIF copy and Copy link fail with the same notice and Open action", async ({ page }) => {
    await app(page, { clipboard: false });
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await cell(page, "t1-1").locator(".tile").press("Enter");
    await expect(page.locator("#snackbar-alert")).toHaveText("Copy failed");
    await expect(page.locator("#snackbar-button")).toHaveText("Open");
    await tool(page, "t1-2", "link");
    await expect(page.locator("#snackbar-alert")).toHaveText("Copy failed");
    await expect(page.locator("#snackbar-button")).toHaveText("Open");
});

test("a round response without four complete options shows the retry notice and no card", async ({
    page,
}) => {
    await app(page, {
        set: () => ({
            options: (token) =>
                [0, 1, 2, 3].map((i) => ({
                    ...option(i, token),
                    mime: i ? "image/png" : undefined,
                })),
        }),
    });
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#snackbar-alert")).toHaveText("Try again");
    await expect(page.locator(".cell")).toHaveCount(0);
});

test("ops#217 image and GIF memes open with their captions and keep their places; the switch hides and shows the same words without a request", async ({
    page,
}) => {
    const { sent, errors } = await app(page, {
        clipboard: true,
        set: () => ({
            options: (token) =>
                [0, 1, 2, 3].map((i) => ({ ...option(i, token), caption: i ? `words ${i}` : "" })),
        }),
    });
    const calls: string[] = [];
    page.on("request", (r) => r.method() === "POST" && calls.push(new URL(r.url()).pathname));
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator(".caption").nth(1)).toHaveText("words 1");
    await expect(page.locator(".caption").nth(1)).toBeVisible();
    await cell(page, "t1-2").locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    const copied = () =>
        page.evaluate(() => (window as unknown as { __copied: Blob }).__copied.size);
    expect(await copied()).not.toBe(png.length);
    const alts = page.locator("#options .tile img");
    expect(await alts.evaluateAll((all) => all.map((i) => i.getAttribute("alt")))).toEqual(
        [0, 1, 2, 3].map((i) => `t1-${i}`),
    );
    await expect(cell(page, "t1-2").locator(".chips")).toHaveText(/Your pick/);
    await expect(cell(page, "t1-2").locator(".chip[data-mark=human]")).toBeVisible();
    await expect(cell(page, "t1-0").locator(".chip[data-mark=ai]")).toBeVisible();
    await expect(cell(page, "t1-0").locator("[data-tool=caption]")).toBeHidden();
    const save = async (alt: string) => {
        const file = page.waitForEvent("download");
        await tool(page, alt, "download");
        const bytes = readFileSync((await (await file).path())!);
        await page.keyboard.press("Escape");
        return bytes;
    };
    for (const [alt, source] of [
        ["t1-2", png],
        ["t1-1", gif],
    ] as const) {
        const meme = cell(page, alt);
        const toggle = meme.locator("[data-tool=caption]");
        const words = await save(alt);
        expect(words.equals(source)).toBe(false);
        await expect(toggle).toHaveAttribute("aria-pressed", "true");
        expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await toggle.press("Enter");
        await expect(toggle).toHaveAttribute("aria-pressed", "false");
        await expect(meme.locator(".caption")).toBeHidden();
        expect((await save(alt)).equals(source)).toBe(true);
        await toggle.press("Enter");
        await expect(meme.locator(".caption")).toBeVisible();
        expect((await save(alt)).equals(words)).toBe(true);
    }
    expect(calls.filter((path) => path !== "/api/activity")).toEqual(["/api/choices"]);
    expect(sent.rounds).toHaveLength(1);
    expect(errors).toEqual([]);
});

test("ops#217 the copy button of the already-picked notice follows the caption switch", async ({
    page,
}) => {
    await app(page, {
        clipboard: true,
        pick: 2,
        set: () => ({
            options: (token) =>
                [0, 1, 2, 3].map((i) => ({ ...option(i, token), caption: `words ${i}` })),
        }),
    });
    await pick(page, "t1-0");
    await expect(page.locator("#snackbar-button")).toHaveText("Copy image");
    await expect(page.locator("#end-title")).toBeFocused();
    const toggle = cell(page, "t1-2").locator("[data-tool=caption]");
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const size = () =>
        page.evaluate(() => (window as unknown as { __copied: Blob | null }).__copied?.size);
    await expect.poll(size, "the automatic copy is over").toBeGreaterThan(0);
    const copied = async (copy: () => Promise<void>) => {
        await page.evaluate(() => Object.assign(window, { __copied: null }));
        await copy();
        await expect.poll(size).toBeGreaterThan(0);
        return size();
    };
    const notice = await copied(() => page.locator("#snackbar-button").click());
    expect(notice).toBe(await copied(() => tool(page, "t1-2", "copy")));
});

for (const touch of [false, true])
    for (const reducedMotion of ["no-preference", "reduce"] as const)
        test(`a double ${touch ? "tap" : "click"} opens any meme full screen, before and after the pick, motion ${reducedMotion}`, async ({
            page,
        }) => {
            await page.emulateMedia({ reducedMotion });
            const { sent } = await app(page, { clipboard: true });
            await page.goto("/en");
            await page.locator("#text").fill("hi");
            await page.locator("#submit").click();
            const viewer = page.locator("#viewer");
            for (const alt of ["t1-1", "t1-0", "t1-1"]) {
                const tile = cell(page, alt).locator(".tile");
                await tile.scrollIntoViewIfNeeded();
                const box = (await tile.boundingBox())!;
                const at = [box.x + box.width / 2, box.y + box.height * 0.7] as const;
                if (touch) {
                    await page.touchscreen.tap(...at);
                    await page.touchscreen.tap(...at);
                } else await page.mouse.dblclick(...at);
                await expect(viewer.locator(`img[alt="${alt}"]`)).toBeVisible();
                await page.locator("#viewer-close").click();
                await expect(viewer).toBeHidden();
                await expect(page.locator("#options .cell")).toHaveCount(4);
            }
            expect(sent.choices).toHaveLength(1);
        });

test("a double click whose choice fails at once sends one choice", async ({ page }) => {
    await app(page, { clipboard: true });
    let choices = 0;
    await page.route("**/api/choices", (route) => (choices++, route.abort()));
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await cell(page, "t1-0").locator(".tile").dblclick({ delay: 100 });
    await expect(page.locator("#snackbar-alert")).not.toHaveText("");
    expect(choices).toBe(1);
});

test("a double click on an expired round does not open the old meme after the next pick", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    let expired = false;
    await page.route("**/api/choices", async (route) => {
        if (expired) return route.fallback();
        expired = true;
        await new Promise((done) => setTimeout(done, 700));
        await route.fulfill({ status: 410, json: {} });
    });
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await cell(page, "t1-0").locator(".tile").dblclick();
    await page.locator("#snackbar-button").click();
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const next = page.locator("#options .cell .tile").first();
    await expect(next).toBeVisible();
    await next.click();
    await expect(page.locator("#end-title")).toBeFocused();
    await expect(page.locator("#options .cell .tools:not([inert])")).toHaveCount(4);
    await expect(page.locator("#viewer")).toBeHidden();
});

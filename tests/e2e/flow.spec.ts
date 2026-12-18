import { expect, test } from "@playwright/test";
import { REDIRECTS } from "../../src/lib/config.ts";
import { TERMS } from "../../src/lib/translations.ts";
import { app, cell, option, png, tool } from "./app.ts";

test("draft, pad, answers, caption, media, sets cancelled by Edit and language", async ({
    page,
}) => {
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
        AbortSignal.timeout = () =>
            (
                Object.assign(window, { deadline: new AbortController() }) as unknown as {
                    deadline: AbortController;
                }
            ).deadline.signal;
    });
    let answer = 200;
    let bad = false;
    let caption: ((text: string | null) => void) | null = null;
    const { sent, errors } = await app(page, {
        pick: 1,
        image: (route) =>
            route.fulfill(
                bad
                    ? { contentType: "text/html", body: "Not an image" }
                    : { contentType: "image/png", body: png },
            ),
        set: (i) => (i ? new Promise(() => {}) : undefined),
        captions: (route) =>
            new Promise(
                (done) =>
                    (caption = (text) =>
                        void (
                            text === null
                                ? route.abort()
                                : route.fulfill({ json: { caption: text } })
                        ).then(done)),
            ),
        answers: () => answer,
    });
    const q = page.locator.bind(page);
    await page.goto("/en/intent");
    await expect(q("#submit")).toBeEnabled();
    await expect(q("#text")).toHaveValue("");
    const pad = (await q("#pad").boundingBox())!;
    await q("#pad").tap({ position: { x: pad.width * 0.8, y: pad.height / 2 } });
    await expect(q("#choices")).toBeVisible();
    expect(sent.rounds).toHaveLength(1);
    expect((sent.rounds[0]!.emotion as { joy: number }).joy).toBeGreaterThan(0);
    await q(".tile").first().press("Enter");
    await expect(q("#atypical")).toBeVisible();
    await expect(q(".cell").first()).toHaveAttribute("data-mark", "human");
    await expect(q(".tile img").first()).toHaveAttribute("alt", "t1-1");
    await expect(q("#snackbar-button")).toHaveText("Copy link");
    await q("[data-atypical=yes]").click();
    await expect(q("[data-atypical=yes]")).toHaveAttribute("aria-pressed", "true");

    await page.evaluate(() => (window as unknown as { seedAnswer: () => void }).seedAnswer());
    await q("#forget-answer").click();
    await expect(q("#forget-answer")).toBeHidden();
    await expect(q("#snackbar-alert")).toContainText("only in this tab");
    const write = q("[data-tool=caption]").first();
    await write.click();
    await expect.poll(() => caption).not.toBeNull();
    await expect(q("#edit")).toBeDisabled();
    await page.evaluate(() =>
        (window as unknown as { deadline: AbortController }).deadline.abort(),
    );
    caption!(null);
    await expect(q("#edit")).toBeEnabled();
    await expect(q("#snackbar-alert")).not.toHaveText("");
    caption = null;
    await write.click();
    await expect.poll(() => caption).not.toBeNull();
    caption!("Good call");
    await expect(q(".caption").first()).toHaveText("Good call");
    await expect(q("#snackbar-alert")).toHaveText("");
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
    await page.goto("/en/intent");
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
    await page.goto("/en/intent");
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

test("copy and download accept an image served as image/jpg", async ({ page }) => {
    await app(page, {
        clipboard: true,
        mime: () => "image/jpeg",
        image: (route) => route.fulfill({ contentType: "image/jpg", body: png }),
    });
    await page.goto("/en/intent");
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
    await page.goto("/en/intent");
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
    await page.goto("/en/intent");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#snackbar-alert")).toHaveText("Try again");
    await expect(page.locator(".cell")).toHaveCount(0);
});

test("the terms disclose set type, media and per-card activity in both languages", async ({
    page,
}) => {
    await page.goto("/en/terms");
    await expect(page.locator("#research + p")).toContainText("We do not store caption text.");
    await page.goto("/terms");
    await expect(page.locator("#research + p")).toHaveText(TERMS.pl.research);
    await expect(page.locator("#images + p")).toContainText(TERMS.pl.gifUse);
    await page.goto("/en/terms");
    await expect(page.locator("#images + p")).toContainText(TERMS.en.gifUse);
});

test("intent is the only mode: no switch, the request wait covers the page, requests carry mode intent, /reply redirects", async ({
    page,
}) => {
    let respond = () => {};
    const held = new Promise<void>((done) => (respond = done));
    const { sent } = await app(page, { set: () => held });
    await page.goto("/en", { waitUntil: "networkidle" });
    await expect(page.locator(".modes")).toHaveCount(0);
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const wait = page.locator("#loader canvas");
    await expect(wait).toBeVisible();
    const box = (await wait.boundingBox())!;
    const view = page.viewportSize()!;
    expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([
        0,
        0,
        view.width,
        view.height,
    ]);
    respond();
    await expect(page.locator("#choices")).toBeVisible();
    await expect(wait).toHaveCount(0, { timeout: 3000 });
    expect(sent.rounds[0]!.mode).toBe("intent");
    for (const [from, to] of Object.entries(REDIRECTS)) {
        const res = await page.request.get(from, { maxRedirects: 0 });
        expect(res.status()).toBe(301);
        expect(res.headers().location).toBe(to);
    }
});

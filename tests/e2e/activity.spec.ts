import { expect, test, type Page } from "@playwright/test";
import { ACTIVITY } from "../../src/lib/config.ts";
import { app, cell, png, tool } from "./app.ts";

const bits = (...names: (keyof typeof ACTIVITY)[]) =>
    names.reduce((m, n) => m | (1 << ACTIVITY[n]), 0);

async function pick(page: Page, alt: string) {
    await page.goto("/en/intent");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await cell(page, alt).locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
}

test("one batch carries the auto copy, a copied image and a copied link of their own slots", async ({
    page,
}) => {
    const { sent } = await app(page, { clipboard: true });
    await pick(page, "t1-1");
    await tool(page, "t1-2", "copy");
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    await tool(page, "t1-0", "link");
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    await page.locator("#edit").click();
    await expect
        .poll(() => sent.activity)
        .toEqual([
            { receipt: "r-t1", masks: [bits("copyLink"), bits("autoCopy"), bits("copyImage"), 0] },
        ]);
});

test("aborted shares, failed copies, cancelled and unchanged edits send nothing", async ({
    page,
}) => {
    const { sent } = await app(page, { clipboard: false, share: "abort" });
    await pick(page, "t1-2");
    await tool(page, "t1-2", "send");
    await tool(page, "t1-2", "copy");
    await expect(page.locator("#snackbar-alert")).toHaveText("Copy failed");
    const edit = cell(page, "t1-2");
    await edit.locator("[data-tool=edit]").click();
    await edit.locator(".caption-input").fill("never saved");
    await edit.locator(".caption-input").press("Escape");
    await edit.locator("[data-tool=edit]").click();
    await edit.locator("[data-tool=done]").click();
    await page.locator("#edit").click();
    await page.waitForTimeout(500);
    expect(sent.activity).toEqual([]);
});

test("captions and downloads mark AI, edited, manual and exported-with-caption bits", async ({
    page,
}) => {
    const { sent } = await app(page, { clipboard: false });
    await pick(page, "t1-0");
    const ai = cell(page, "t1-2");
    await ai.locator("[data-tool=caption]").click();
    await expect(ai.locator(".caption")).toHaveText("AI words");
    await ai.locator("[data-tool=edit]").click();
    await ai.locator(".caption-input").fill("");
    await ai.locator("[data-tool=done]").click();
    await ai.locator("[data-tool=edit]").click();
    await ai.locator(".caption-input").fill("from scratch");
    await ai.locator("[data-tool=done]").click();
    const own = cell(page, "t1-3");
    await own.locator("[data-tool=edit]").click();
    await own.locator(".caption-input").fill("hand made");
    await own.locator("[data-tool=done]").click();
    for (const alt of ["t1-3", "t1-1"]) {
        const download = page.waitForEvent("download");
        await tool(page, alt, "download");
        await download;
    }
    await page.locator("#edit").click();
    await expect
        .poll(() => sent.activity)
        .toEqual([
            {
                receipt: "r-t1",
                masks: [
                    0,
                    bits("downloadStarted"),
                    bits("aiGenerated", "aiEdited", "manual"),
                    bits("manual", "downloadStarted", "exportedWithCaption"),
                ],
            },
        ]);
});

test("an action that ends after a re-roll is sent with the round it started in", async ({
    page,
}) => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    let hold = false;
    const { sent } = await app(page, {
        clipboard: true,
        image: async (route, i) => {
            if (hold && i === 2) await held;
            await route.fulfill({ contentType: "image/png", body: png });
        },
    });
    await pick(page, "t1-1");
    hold = true;
    await tool(page, "t1-2", "copy");
    await page.locator("[data-reroll=sadder]").click();
    await expect(cell(page, "t2-0")).toBeVisible();
    release();
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    await page.locator("#edit").click();
    await expect
        .poll(() => sent.activity)
        .toEqual([
            { receipt: "r-t1", masks: [0, bits("autoCopy"), 0, 0] },
            { receipt: "r-t1", masks: [0, 0, bits("copyImage"), 0] },
        ]);
});

test("unsent activity leaves on pagehide and is sent once more after a server error", async ({
    page,
}) => {
    const { sent } = await app(page, { clipboard: true });
    await pick(page, "t1-0");
    await expect(page.locator("#snackbar-status")).toHaveText("Copied");
    await page.route("**/api/activity", (route) => route.fulfill({ status: 503, json: {} }), {
        times: 1,
    });
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide")));
    await expect
        .poll(() => sent.activity)
        .toEqual([{ receipt: "r-t1", masks: [bits("autoCopy"), 0, 0, 0] }]);
});

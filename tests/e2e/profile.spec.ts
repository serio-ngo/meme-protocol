import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_MEDIA, EXAMPLE_QUERY } from "../../src/lib/config.ts";
import { app, cell, gif, history, png, profileOf, tool } from "./app.ts";

const webm = readFileSync(new URL("./short.webm", import.meta.url));

async function submit(page: Page) {
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
}

test("each search by words, mood or example adds one entry that keeps no words", async ({
    page,
}) => {
    const { sent } = await app(page);
    await page.goto("/en");
    await page.locator("#text").fill("secretwords");
    await submit(page);
    const text = { what: "search", media: DEFAULT_MEDIA, from: "text" };
    expect(await history(page)).toEqual([text]);
    await page.locator("#edit").click();
    await page.locator("#text").fill("");
    await page.locator("#pad").tap({ position: { x: 20, y: 20 } });
    await expect(page.locator("#choices")).toBeVisible();
    const mood = { ...text, from: "mood" };
    expect(await history(page)).toEqual([text, mood]);
    const examples = await page.locator("#flow").getAttribute("data-examples");
    await page.goto(`/en?${EXAMPLE_QUERY}=${JSON.parse(examples!)[0].id}`);
    await submit(page);
    expect(await history(page)).toEqual([text, mood, { ...text, from: "example" }]);
    expect(JSON.stringify(await profileOf(page))).not.toContain("secretwords");
    expect(JSON.stringify(sent.rounds)).not.toMatch(/"(log|what)"/);
});

test("each pick, copy, download and share adds one entry with its media and no caption", async ({
    page,
}) => {
    const { sent } = await app(page, {
        clipboard: true,
        set: (i) => ({ random: i === 2 }),
    });
    const bodies: string[] = [];
    page.on("request", (request) => void bodies.push(request.postData() ?? ""));
    await page.goto("/en");
    await page.locator("#text").fill("secretwords");
    await submit(page);
    const log = [{ what: "search", media: DEFAULT_MEDIA, from: "text" }] as object[];
    const added = async (entry: object) => {
        log.push(entry);
        await expect.poll(() => history(page)).toEqual(log);
    };
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await added({ what: "pick", media: "image", set: "balanced", same: true });
    await tool(page, "t1-2", "copy");
    await added({ what: "copyImage", media: "image" });
    await tool(page, "t1-1", "link");
    await added({ what: "copyLink", media: "gif" });
    const download = page.waitForEvent("download");
    await tool(page, "t1-3", "download");
    await download;
    await added({ what: "downloadStarted", media: "image" });
    await tool(page, "t1-2", "send");
    await added({ what: "nativeShareCompleted", media: "image" });
    const edit = cell(page, "t1-2");
    await edit.locator("[data-tool=edit]").click();
    await edit.locator(".caption-input").fill("secretcaption");
    await edit.locator("[data-tool=done]").click();
    await page.locator("[data-set='1']").click();
    await cell(page, "t2-1").locator(".tile").press("Enter");
    await added({ what: "pick", media: "gif", set: "literal", same: false });
    await page.locator("[data-set='2']").click();
    await cell(page, "t3-0").locator(".tile").press("Enter");
    await added({ what: "pick", media: "image", set: "abstract", same: null });
    expect(JSON.stringify(await profileOf(page))).not.toMatch(/secret/);
    expect(sent.choices).toHaveLength(3);
    expect(bodies.join() + JSON.stringify(sent.rounds)).not.toMatch(/"(log|what)"/);
});

test("each file turned into ASCII and a copy of it add one entry without the file name", async ({
    page,
}) => {
    await app(page, { clipboard: true });
    await page.goto("/en/ascii");
    const upload = (name: string, mimeType: string, buffer: Buffer) =>
        page.locator("#file").setInputFiles({ name, mimeType, buffer });
    await upload("secretfile.png", "image/png", png);
    const still = { what: "convert", kind: "image" };
    expect(await history(page)).toEqual([still]);
    await expect(cell(page, "secretfile.png").locator(".ascii-loader")).toHaveCount(0, {
        timeout: 15_000,
    });
    await tool(page, "secretfile.png", "copy");
    const copy = { what: "copyImage", media: "ascii" };
    await expect.poll(() => history(page)).toEqual([still, copy]);
    await upload("secretfile.gif", "image/gif", gif);
    await upload("secretfile.webm", "video/webm", webm);
    await expect
        .poll(() => history(page))
        .toEqual([still, copy, { ...still, kind: "gif" }, { ...still, kind: "video" }]);
    expect(JSON.stringify(await profileOf(page))).not.toContain("secretfile");
});

test("two tabs of one browser keep both of their actions in the history", async ({
    page,
    context,
}) => {
    const other = await context.newPage();
    for (const tab of [page, other]) {
        await app(tab);
        await tab.goto("/en");
    }
    for (const tab of [page, other]) {
        await tab.bringToFront();
        await tab.locator("#text").fill("hi");
        await submit(tab);
    }
    const search = { what: "search", media: DEFAULT_MEDIA, from: "text" };
    expect(await history(page)).toEqual([search, search]);
});

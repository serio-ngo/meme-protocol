import { chromium, expect, test } from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";

type Chrome = {
    i18n: { getMessage: (key: string) => string };
    storage: { session: { set: (value: object) => Promise<void> } };
};
import { fileURLToPath } from "node:url";

test("the extension shows the server's limit message, invalid responses and missing images", async () => {
    const path = fileURLToPath(new URL("../../extension", import.meta.url));
    const profile = mkdtempSync(
        fileURLToPath(new URL("../../.wrangler/profile-", import.meta.url)),
    );
    const context = await chromium.launchPersistentContext(profile, {
        channel: "chromium",
        args: [
            `--disable-extensions-except=${path}`,
            `--load-extension=${path}`,
            "--host-resolver-rules=MAP meme.serio.org.pl ~NOTFOUND,MAP fixture.invalid ~NOTFOUND",
        ],
    });
    try {
        const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        const url = worker.url().replace(/[^/]+$/, "result.html");
        const calls: string[] = [];
        await context.route("https://meme.serio.org.pl/**", (route) => {
            const text = route.request().postDataJSON().text as string;
            calls.push(text);
            if (text === "bad JSON")
                return route.fulfill({ contentType: "text/html", body: "Unavailable" });
            if (text.length > 1000)
                return route.fulfill({ status: 400, json: { error: "Too long" } });
            return route.fulfill({
                json: { top: { url: "https://fixture.invalid/missing.png", alt: "Test" } },
            });
        });
        await context.route("https://fixture.invalid/**", (route) =>
            route.fulfill({ status: 404 }),
        );
        const page = context.pages()[0] ?? (await context.newPage());
        const failed = await worker.evaluate(() =>
            (globalThis as unknown as { chrome: Chrome }).chrome.i18n.getMessage("failed"),
        );
        for (const [value, notice] of [
            ["x".repeat(1_500), "Too long"],
            ["bad JSON", failed],
            ["missing image", failed],
        ]) {
            await worker.evaluate(
                (text) =>
                    (globalThis as unknown as { chrome: Chrome }).chrome.storage.session.set({
                        text,
                    }),
                value,
            );
            await page.goto(url);
            await expect(page.locator("#status")).toHaveText(notice!);
            await expect(page.locator("#source")).toBeHidden();
            await expect(page.locator("#meme")).toBeHidden();
        }
        expect(calls).toEqual(["x".repeat(1_500), "bad JSON", "missing image"]);
    } finally {
        await context.close();
        rmSync(profile, { recursive: true, force: true });
    }
});

import { expect, test } from "@playwright/test";
import { icons } from "../../.brand/ascii/codes.mjs";
import { MANIFEST, ROUTES, SITE } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";

const paths = ["/", ROUTES.ascii, ROUTES.stats, ROUTES.terms].flatMap((path) => [
    path,
    localPath("en", path),
]);

test("ops#224 every page and the installed app are named znak at znak.serio.org.pl", async ({
    page,
}) => {
    for (const path of paths) {
        await page.goto(path);
        const head = (await page.locator("head").innerHTML()) + (await page.title());
        expect(head, path).toContain("znak");
        expect(head, path).not.toMatch(/meme[ _]protocol|meme\.serio/i);
        await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
            "href",
            new RegExp(`^${SITE}/`),
        );
        await expect(page.getByRole("banner").getByRole("link", { name: "znak" })).toBeVisible();
    }
    expect((await (await page.request.get(MANIFEST.path)).json()).name).toBe("znak");
});

test("ops#224 at 320 px nothing scrolls sideways, targets are 44 px and icons come from the kit", async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 820 });
    for (const path of paths) {
        await page.goto(path, { waitUntil: "networkidle" });
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
            path,
        ).toBeLessThanOrEqual(320);
        const targets = await page
            .locator("header a, header button, .compose button, .a-btn")
            .filter({ visible: true })
            .evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
        for (const { width, height } of targets)
            expect(Math.min(width, height), path).toBeGreaterThanOrEqual(44);
        const codes = await page
            .locator(".a-i")
            .evaluateAll((all) => all.map((el) => el.getAttribute("data-code")));
        expect(codes.every((code) => Object.values(icons).includes(code!))).toBe(true);
    }
});

test("ops#224 pressing a media type presses only that button", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const pressed = page.locator('.media [aria-pressed="true"]');
    await page.getByRole("button", { name: "GIF", exact: true }).click();
    await expect(pressed).toHaveText(["GIF"]);
});

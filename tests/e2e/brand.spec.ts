import { expect, test } from "@playwright/test";
import { ROUTES, SITE } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";

const paths = ["/", ROUTES.ascii, ROUTES.times, ROUTES.stats, ROUTES.terms, ROUTES.profile].flatMap(
    (path) => [path, localPath("en", path)],
);

test("ops#224 every page is titled znak and canonical at znak.serio.org.pl", async ({ page }) => {
    for (const path of paths) {
        await page.goto(path);
        await expect(page).toHaveTitle(/(^| · )znak( · |$)/);
        await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
            "href",
            new URL(path, SITE).href,
        );
    }
});

test("ops#224 at 320 px nothing scrolls sideways and targets are 44 px", async ({ page }) => {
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
    }
});

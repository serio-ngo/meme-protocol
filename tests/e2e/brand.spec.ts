import { expect, test, type Page } from "@playwright/test";
import { BRAND_PAGE, ROUTES, SITE } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";
import { painted, proof } from "./app.ts";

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

for (const path of ["/", localPath("en", "/")])
    test(`ops#224 the header stays in one row at every width around its breakpoints, ${path}`, async ({
        page,
    }) => {
        await page.goto(path, { waitUntil: "networkidle" });
        const middle = (el: Element) => {
            const box = el.getBoundingClientRect();
            return box.y + box.height / 2;
        };
        for (const width of [320, 359, 360, 399, 400, 479, 480, 511, 512, 543, 544]) {
            await page.setViewportSize({ width, height: 700 });
            const [brand, end] = await Promise.all(
                [".brand", ".header-end"].map((at) => page.locator(at).evaluate(middle)),
            );
            expect(Math.abs(brand! - end!), `${width}`).toBeLessThan(2);
        }
    });

test("ops#224 pressing a media type presses only that button", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const pressed = page.locator('.media [aria-pressed="true"]');
    await expect(pressed).toHaveText(["ASCII"]);
    await page.getByRole("button", { name: "GIF", exact: true }).click();
    await expect(pressed).toHaveText(["GIF"]);
});

test("ops#224 without JavaScript a dark system gets the light page", async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled: false, colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 250, 251)");
    await expect(page.getByRole("switch")).toBeHidden();
    await page.close();
});

const headerMark = (page: Page) =>
    page
        .getByRole("banner")
        .getByRole("link", { name: BRAND_PAGE.name, exact: true })
        .locator('canvas.ascii-loader[aria-hidden="true"]');

const drawn = (page: Page) => headerMark(page).evaluate((c: HTMLCanvasElement) => c.toDataURL());

test("the header znak is a moving ASCII mark on wide and narrow screens", async ({ page }) => {
    for (const width of [1280, 360]) {
        await page.setViewportSize({ width, height: 820 });
        await page.goto("/");
        await expect(headerMark(page), `${width}`).toBeVisible();
        await expect.poll(() => painted(page, "::after"), `${width}`).toBeGreaterThan(0);
        const letters = await painted(page, "::before");
        expect(letters > 0, `${width}`).toBe(width === 1280);
        const first = await drawn(page);
        await expect.poll(() => drawn(page), `${width}`).not.toBe(first);
        await proof(page, "the header znak is a moving ASCII mark on wide and narrow screens");
    }
});

test("the header ASCII mark stands still under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(headerMark(page)).toBeVisible();
    await expect.poll(() => painted(page, "::after")).toBeGreaterThan(0);
    const first = await drawn(page);
    await page.waitForTimeout(1_000);
    expect(await drawn(page)).toBe(first);
    await proof(page, "the header ASCII mark stands still under reduced motion");
});

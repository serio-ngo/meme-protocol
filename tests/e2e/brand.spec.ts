import { expect, test, type Page } from "@playwright/test";
import { icons } from "../../.brand/ascii/codes.mjs";
import { BRAND_PAGE, MANIFEST, ROUTES, SITE } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";
import { painted, proof } from "./app.ts";

const paths = ["/", ROUTES.ascii, ROUTES.times, ROUTES.stats, ROUTES.terms].flatMap((path) => [
    path,
    localPath("en", path),
]);

test("ops#224 every page and the installed app are named znak at znak.serio.org.pl", async ({
    page,
}) => {
    for (const path of paths) {
        await page.goto(path);
        await expect(page).toHaveTitle(/(^| · )znak( · |$)/);
        await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
            "content",
            "znak",
        );
        expect(await page.locator("head").innerHTML(), path).not.toMatch(
            /meme[ _]protocol|meme\.serio/i,
        );
        await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
            "href",
            new URL(path, SITE).href,
        );
        await expect(
            page.getByRole("banner").getByRole("link", { name: "znak", exact: true }),
        ).toBeVisible();
    }
    expect((await (await page.request.get(MANIFEST.path)).json()).name).toBe("znak");
});

for (const colorScheme of ["light", "dark"] as const)
    test(`ops#224 at 320 px nothing scrolls sideways, targets are 44 px and icons come from the kit, ${colorScheme}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 820 });
        await page.emulateMedia({ colorScheme });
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

test("the microphone sits above the arrow on a small phone and beside it when there is room", async ({
    page,
}) => {
    await page.addInitScript(() =>
        Object.assign(window, { SpeechRecognition: class {}, webkitSpeechRecognition: class {} }),
    );
    await page.goto("/", { waitUntil: "networkidle" });
    const box = async (at: string) => (await page.locator(at).boundingBox())!;
    for (const width of [320, 368, 383, 384, 390]) {
        await page.setViewportSize({ width, height: 520 });
        const [mic, send, field] = [
            await box("#dictate"),
            await box("#submit"),
            await box(".field-box"),
        ];
        expect(field.width, `${width}`).toBe(width - 32);
        if (width < 384) {
            expect(mic.x, `${width}`).toBe(send.x);
            expect(mic.y + mic.height, `${width}`).toBeLessThanOrEqual(send.y);
        } else expect(mic.y, `${width}`).toBe(send.y);
    }
    await page.setViewportSize({ width: 360, height: 520 });
    await page.locator("#dictate").evaluate((mic) => mic.toggleAttribute("hidden", true));
    const [media, send] = [await box(".media"), await box("#submit")];
    expect(send.y, "without a microphone the arrow stays beside the media types").toBe(media.y);
});

test("ops#224 pressing a media type presses only that button", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const pressed = page.locator('.media [aria-pressed="true"]');
    await expect(pressed).toHaveText(["ASCII"]);
    await page.getByRole("button", { name: "GIF", exact: true }).click();
    await expect(pressed).toHaveText(["GIF"]);
});

test("ops#224 without JavaScript a dark system gets the light page in every colour", async ({
    browser,
}) => {
    const page = await browser.newPage({ javaScriptEnabled: false, colorScheme: "dark" });
    await page.goto("/");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(252, 250, 251)");
    await expect(page.locator("body")).toHaveCSS("color", "rgb(17, 17, 17)");
    await expect(page.locator(".lead")).toHaveCSS("color", "rgb(74, 66, 58)");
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
        const noise = await headerMark(page).evaluate((c: HTMLCanvasElement) =>
            Math.max(
                ...c
                    .getContext("2d")!
                    .getImageData(0, 0, c.width, 8)
                    .data.filter((_, i) => i % 4 === 3),
            ),
        );
        expect(noise, `${width}`).toBeLessThan(80);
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

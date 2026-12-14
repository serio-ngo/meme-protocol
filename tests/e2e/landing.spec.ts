import { expect, test } from "@playwright/test";

for (const width of [390, 1440])
    test(`ops#216 at ${width} px the landing shows ASCII type and keeps every background shape inside the window`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/", { waitUntil: "networkidle" });
        await expect(page.locator(".hero .line[data-painted]")).toHaveCount(3);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Wyraź\s*to\s*memem/);
        await expect(page.locator(".brand .logo[data-painted]")).toHaveCount(1);
        for (const canvas of await page.locator("canvas.ascii-type").all())
            await expect(canvas).toHaveAttribute("aria-hidden", "true");
        await expect(page.locator("svg.px text").first()).toBeAttached();
        const inner = await page.evaluate(() => document.documentElement.clientWidth);
        for (const svg of await page.locator(".sprites svg").all()) {
            const box = await svg.boundingBox();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(inner);
        }
    });

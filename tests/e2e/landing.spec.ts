import { expect, test, type Page } from "@playwright/test";

const ink = (page: Page, png: Buffer) =>
    page.evaluate(async (b64) => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const img = await createImageBitmap(blob);
        const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
        c.drawImage(img, 0, 0);
        const d = c.getImageData(0, 0, img.width, img.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4)
            sum +=
                Math.abs(d[i]! - d[0]!) + Math.abs(d[i + 1]! - d[1]!) + Math.abs(d[i + 2]! - d[2]!);
        return sum / (d.length / 4) / 765;
    }, png.toString("base64"));

for (const width of [390, 1440])
    test(`ops#216 at ${width} px the landing shows ASCII type as dark as the pixel font and keeps every background shape inside the window`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/", { waitUntil: "networkidle" });
        await expect(page.locator(".hero .line[data-painted]")).toHaveCount(3);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Wyraź\s*to\s*memem/);
        await expect(page.locator(".brand .logo[data-painted]")).toHaveCount(1);
        for (const canvas of await page.locator("canvas.ascii-type").all())
            await expect(canvas).toHaveAttribute("aria-hidden", "true");
        await expect(page.locator(".feel-title[data-ascii], .modes [data-ascii]")).toHaveCount(0);
        const line = page.locator(".hero .line").last();
        const ascii = await ink(page, await line.screenshot());
        await page.evaluate(() =>
            document.querySelectorAll("[data-painted]").forEach((e) => {
                e.removeAttribute("data-painted");
                e.querySelector("canvas")?.remove();
            }),
        );
        const ratio = ascii / (await ink(page, await line.screenshot()));
        expect(ratio).toBeGreaterThan(0.85);
        expect(ratio).toBeLessThan(1.25);
        const inner = await page.evaluate(() => document.documentElement.clientWidth);
        for (const svg of await page.locator(".sprites svg").all()) {
            const box = await svg.boundingBox();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(inner);
        }
    });

test("ops#216 the background shows one static ASCII shape at a time, in turn", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const shapes = page.locator("#flow .sprites svg");
    const timing = await shapes.evaluateAll((all) =>
        all.map((s) => {
            const style = getComputedStyle(s);
            return [
                style.animationName,
                style.animationDelay,
                s.querySelectorAll("g[style]").length,
            ];
        }),
    );
    expect(new Set(timing.map(([name]) => name))).toEqual(new Set(["sprite"]));
    expect(new Set(timing.map(([, delay]) => delay)).size).toBe(timing.length);
    expect(timing.every(([, , moving]) => moving === 0)).toBe(true);
    await page.waitForTimeout(3000);
    const shown = await shapes.evaluateAll(
        (all) => all.filter((s) => Number(getComputedStyle(s).opacity) > 0.01).length,
    );
    expect(shown).toBe(1);
    const boxes = (sel: string) =>
        page.locator(sel).evaluateAll((all) => all.map((s) => s.getAttribute("viewBox")));
    const [hero, steps] = [await boxes("#flow .sprites svg"), await boxes(".how .sprites svg")];
    expect(hero.every((box, i) => box !== steps[i])).toBe(true);
});

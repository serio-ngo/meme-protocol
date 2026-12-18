import { expect, test, type Locator, type Page } from "@playwright/test";
import { ASCII } from "../../src/lib/config.ts";

const ink = async (el: Locator) =>
    el.page().evaluate(
        async (png) => {
            const img = await createImageBitmap(await (await fetch(png)).blob());
            const g = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
            g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, img.width, img.height).data;
            return d.reduce((s, v, i) => (i % 4 === 3 ? s : s + Math.abs(v - d[i % 4]!)), 0);
        },
        `data:image/png;base64,${(await el.screenshot({ style: ".sprites{display:none}" })).toString("base64")}`,
    );

for (const width of [390, 1440])
    test(`ops#216 ASCII replaces landing type and logo at ${width} px`, async ({
        page,
        browser,
    }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/", { waitUntil: "networkidle" });
        const h1 = page.getByRole("heading", { level: 1 });
        await expect(h1).toHaveAccessibleName("Wyraź to memem");
        const left = await page
            .locator(".hero, .landing h2, .vs, .brand .logo")
            .evaluateAll((all) => all.map((el) => el.children[0]!.tagName + el.textContent));
        expect(new Set(left)).toEqual(new Set(["CANVAS"]));
        const plain = await browser.newPage({
            javaScriptEnabled: false,
            reducedMotion: "reduce",
            viewport: { width, height: 900 },
        });
        await plain.goto(page.url(), { waitUntil: "networkidle" });
        const ratio = (await ink(page.locator(".hero"))) / (await ink(plain.locator(".hero")));
        expect(Math.abs(Math.log(ratio))).toBeLessThan(0.2);
        const x = await page
            .locator(".sprites svg")
            .evaluateAll((all) => all.map((s) => s.getBoundingClientRect()));
        expect(x.every((b) => b.x >= 0 && b.right <= width && b.height <= 900)).toBe(true);
    });

const sprites = (page: Page, at = "#flow") =>
    page.locator(`${at} .sprites`).evaluate((box) => ({
        on: box.querySelectorAll("svg[data-on]").length,
        text: box.textContent,
        open: [...box.querySelectorAll("svg > g")].filter(
            (g) => Number(getComputedStyle(g).opacity) > 0.01,
        ).length,
    }));

test("ops#223 backgrounds cycle one ASCII shape at a time through noise", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const seen = [];
    for (let i = 0; i < 12; i++) {
        seen.push(await sprites(page));
        await page.waitForTimeout(350);
    }
    expect(seen.every(({ on, open }) => on <= 1 && open <= 1)).toBe(true);
    expect(new Set(seen.map(({ text }) => text)).size).toBeGreaterThan(2);
    const [hero, steps] = await Promise.all(
        ["#flow", ".how"].map((at) =>
            page
                .locator(`${at} .sprites svg`)
                .evaluateAll((all) => all.map((s) => s.getAttribute("viewBox"))),
        ),
    );
    expect(hero!.every((box, i) => box !== steps![i])).toBe(true);
});

test("ops#223 reduced motion: headers are final at once and backgrounds do not cycle", async ({
    page,
}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const shot = () =>
        page.locator(".hero canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
    const [first, text] = [await shot(), (await sprites(page)).text];
    await page.waitForTimeout(1500);
    expect(await shot()).toBe(first);
    expect(await sprites(page)).toEqual({ on: 0, text, open: 1 });
});

test("ops#223 on a slow first visit the header is never plain text and the loader sits below it", async ({
    page,
}) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 560,
        downloadThroughput: 200_000,
        uploadThroughput: 94_000,
    });
    await page.route("**/*.woff2", async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    await page.locator(".hero").waitFor({ state: "attached" });
    const hero = () =>
        page
            .locator(".hero")
            .evaluate((el) => [!!el.querySelector("canvas"), getComputedStyle(el).visibility]);
    for (let i = 0; i < 4; i++) {
        const [canvas, visibility] = await hero();
        expect(canvas || visibility === "hidden").toBe(true);
        await page.waitForTimeout(150);
    }
    const loader = page.locator(".page-loader");
    await expect(loader).toBeVisible();
    const [top, bottom] = await page.evaluate(() => [
        document.querySelector(".page-loader")!.getBoundingClientRect().top,
        document.querySelector("header")!.getBoundingClientRect().bottom,
    ]);
    expect(top).toBeGreaterThanOrEqual(bottom);
    await page.waitForFunction(
        () => "painted" in (document.querySelector<HTMLElement>(".hero")?.dataset ?? {}),
    );
    await expect(loader.locator("canvas")).toHaveCount(0, {
        timeout: ASCII.loader.holdMs + ASCII.loader.revealMs + 500,
    });
});

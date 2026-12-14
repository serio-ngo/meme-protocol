import { expect, test, type Locator } from "@playwright/test";

const ink = async (el: Locator) =>
    el.page().evaluate(
        async (png) => {
            const img = await createImageBitmap(await (await fetch(png)).blob());
            const g = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
            g.drawImage(img, 0, 0);
            const d = g.getImageData(0, 0, img.width, img.height).data;
            return d.reduce((s, v, i) => (i % 4 === 3 ? s : s + Math.abs(v - d[i % 4]!)), 0);
        },
        `data:image/png;base64,${(await el.screenshot()).toString("base64")}`,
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
        await expect(h1).toHaveAccessibleName(/Wyraź\s*to\s*memem/);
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

test("ops#216 backgrounds reveal one ASCII shape at a time in main's five steps", async ({
    page,
}) => {
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    const [hero, steps] = await Promise.all(
        ["#flow", ".how"].map((at) =>
            page
                .locator(`${at} .sprites svg`)
                .evaluateAll((all) =>
                    all.map((s) => [
                        s.getAttribute("viewBox"),
                        [...s.children].map((g) => getComputedStyle(g).animationName).join(),
                        [...s.children].some((g) => Number(getComputedStyle(g).opacity) > 0.01),
                    ]),
                ),
        ),
    );
    expect(hero!.filter(([, , lit]) => lit)).toHaveLength(1);
    const five = "sprite0,sprite1,sprite2,sprite3,sprite4";
    expect(hero!.every(([box, parts], i) => box !== steps![i]![0] && parts === five)).toBe(true);
});

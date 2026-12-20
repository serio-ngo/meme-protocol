import { expect, test, type Locator, type Page } from "@playwright/test";
import { ASCII_ART } from "../../src/lib/config.ts";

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

const slowFonts = (page: Page) =>
    page.route("**/*.woff2", async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue();
    });

const proof = async (page: Page, name: string) => {
    if (process.env.PROOF_DIR)
        await page.screenshot({ path: `${process.env.PROOF_DIR}/${name}.png`, fullPage: true });
};

test("pages show their body from the first paint without a page loader", async ({ page }) => {
    await page.addInitScript(() => {
        const seen = { loaders: 0, hidden: undefined as string | undefined, first: "" };
        Reflect.set(window, "__seen", seen);
        const tick = () => {
            seen.loaders = Math.max(seen.loaders, document.querySelectorAll(".page-loader").length);
            seen.hidden ??=
                ((l) => l && getComputedStyle(l).opacity)(document.querySelector(".hero .line")) ??
                undefined;
            seen.first ||= document.body ? getComputedStyle(document.body).visibility : "";
            requestAnimationFrame(tick);
        };
        tick();
        new MutationObserver(tick).observe(document, {
            childList: true,
            subtree: true,
            attributes: true,
        });
    });
    for (const [width, height] of [
        [1280, 800],
        [375, 812],
    ] as const)
        for (const path of ["/", "/en/"]) {
            await page.setViewportSize({ width, height });
            await page.goto(path, { waitUntil: "networkidle" });
            expect(await page.evaluate(() => Reflect.get(window, "__seen"))).toEqual({
                loaders: 0,
                hidden: "0",
                first: "visible",
            });
        }
    await proof(page, "pages show their body from the first paint without a page loader");
});

test("the hero shows one hidden ASCII text skeleton per line while fonts load", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await slowFonts(page);
    await page.goto("/", { waitUntil: "commit" });
    const hero = page.locator("h1.hero");
    await expect(hero).toHaveAttribute("data-skeleton", "text");
    const skeletons = hero.locator("canvas[aria-hidden='true']");
    await expect(skeletons).toHaveCount(3);
    const lines = await hero.locator(".line").evaluateAll((all) =>
        all.map((l) => {
            const b = l.getBoundingClientRect();
            return [b.x, b.y, b.width, b.height];
        }),
    );
    const boxes = await skeletons.evaluateAll((all) =>
        all.map((c) => {
            const b = c.getBoundingClientRect();
            return [b.x, b.y, b.width, b.height];
        }),
    );
    expect(lines).toHaveLength(3);
    lines.forEach((line, i) =>
        line.forEach((v, j) => expect(Math.abs(boxes[i]![j]! - v)).toBeLessThanOrEqual(1)),
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Wyraź to memem");
    await proof(page, "the hero shows one hidden ASCII text skeleton per line while fonts load");
});

test("the composer shows one hidden ASCII block skeleton over its whole box while fonts load", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await slowFonts(page);
    await page.goto("/", { waitUntil: "commit" });
    const compose = page.locator(".compose");
    await expect(compose).toHaveAttribute("data-skeleton", "block");
    const skeleton = compose.locator("canvas[aria-hidden='true']");
    await expect(skeleton).toHaveCount(1);
    await expect(skeleton).toHaveCSS("pointer-events", "none");
    const [a, b] = await Promise.all([skeleton.boundingBox(), compose.boundingBox()]);
    for (const k of ["x", "y", "width", "height"] as const)
        expect(Math.abs(a![k] - b![k])).toBeLessThanOrEqual(1);
    await proof(
        page,
        "the composer shows one hidden ASCII block skeleton over its whole box while fonts load",
    );
});

test("focusing a composer control under its skeleton removes the skeleton at once", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await page.route("**/*.woff2", async (route) => {
        await gate;
        await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    const compose = page.locator(".compose");
    await expect(compose).toHaveAttribute("data-skeleton", "block");
    await page.getByRole("textbox", { name: "Wiadomość" }).click();
    await expect(page.locator("#text")).toBeFocused();
    await expect(compose).not.toHaveAttribute("data-skeleton", /.*/, { timeout: ASCII_ART.reveal });
    await expect(compose.locator("canvas[aria-hidden='true']")).toHaveCount(0, {
        timeout: ASCII_ART.reveal,
    });
    release();
    await proof(
        page,
        "focusing a composer control under its skeleton removes the skeleton at once",
    );
});

test("every ASCII type target on a page carries a text skeleton while fonts load", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await slowFonts(page);
    for (const path of ["/ascii", "/stats", "/terms"]) {
        await page.goto(path, { waitUntil: "commit" });
        const targets = page.locator(ASCII_ART.selector);
        await expect(page.locator("[data-skeleton='text']").first()).toBeAttached();
        await expect(targets.and(page.locator(":not([data-skeleton='text'])"))).toHaveCount(0);
    }
    await proof(page, "every ASCII type target on a page carries a text skeleton while fonts load");
});

test("skeletons leave once fonts and the ASCII type are ready, or after the font timeout", async ({
    page,
}) => {
    await slowFonts(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.locator("[data-skeleton]").first()).toBeAttached();
    await expect(page.locator("[data-skeleton]")).toHaveCount(0, {
        timeout: 1500 + ASCII_ART.reveal + 1000,
    });
    await expect(page.locator(".hero canvas")).toHaveCount(1);
    await expect(page.locator(".hero canvas")).toHaveAttribute("aria-label", "Wyraź to memem");
    const stuck = await page.context().newPage();
    await stuck.route("**/*.woff2", () => new Promise(() => {}));
    await stuck.goto("/", { waitUntil: "commit" });
    await expect(stuck.locator("[data-skeleton]").first()).toBeAttached();
    await expect(stuck.locator("[data-skeleton]")).toHaveCount(0, {
        timeout: ASCII_ART.page.maxMs + 1000,
    });
    await stuck.close();
    await proof(
        page,
        "skeletons leave once fonts and the ASCII type are ready, or after the font timeout",
    );
});

test("with reduced motion skeletons leave at once without a dissolve", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await slowFonts(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(page.locator("[data-skeleton]").first()).toBeAttached();
    const result = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((done) => setTimeout(done, 100));
        const left = document.querySelectorAll("[data-skeleton]").length;
        const shot = () =>
            (document.querySelector(".hero canvas") as HTMLCanvasElement).toDataURL();
        const first = shot();
        await new Promise((done) => setTimeout(done, 1500));
        return { left, same: first === shot() };
    });
    expect(result).toEqual({ left: 0, same: true });
    await proof(page, "with reduced motion skeletons leave at once without a dissolve");
});

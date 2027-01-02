import { expect, test, type Page } from "@playwright/test";
import { ASCII_ART } from "../../src/lib/config.ts";
import { proof } from "./app.ts";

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
});

test("ops#223 with reduced motion backgrounds do not cycle", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const { text } = await sprites(page);
    await page.waitForTimeout(1500);
    expect(await sprites(page)).toEqual({ on: 0, text, open: 1 });
});

const slowFonts = (page: Page) =>
    page.route("**/*.woff2", async (route) => {
        await new Promise((done) => setTimeout(done, 1500));
        await route.continue();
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
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Wyraź to znakami");
    await proof(page, "the hero shows one hidden ASCII text skeleton per line while fonts load");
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
    await expect(page.locator(".hero canvas")).toHaveAttribute("aria-label", "Wyraź to znakami");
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

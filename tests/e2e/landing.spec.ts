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

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BRAND, PREF, ROUTES, THEME } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";
import { app, axe, cell, pick, proof } from "./app.ts";

const key = PREF.theme;
const darkBg = "rgb(17, 17, 17)";
const lightBg = "rgb(252, 250, 251)";

const firstFrame = (page: Page) =>
    page.addInitScript(() => {
        const tick = () => {
            if (!document.body) return void requestAnimationFrame(tick);
            Reflect.set(window, "__first", getComputedStyle(document.body).backgroundColor);
        };
        requestAnimationFrame(tick);
    });

const first = (page: Page) => page.evaluate(() => Reflect.get(window, "__first"));

test("ops#224 a dark system paints the page dark from the first frame unless light is stored", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await firstFrame(page);
    await page.goto("/", { waitUntil: "networkidle" });
    expect(await first(page)).toBe(darkBg);
    await expect(page.locator("body")).toHaveCSS("background-color", darkBg);
    await expect(page.locator("body")).toHaveCSS("color", lightBg);
    await expect(page.locator(`.serio [fill="${THEME.text}"]`)).toHaveCount(0);
    await page.evaluate((k) => localStorage.setItem(k, "light"), key);
    await page.reload({ waitUntil: "networkidle" });
    expect(await first(page)).toBe(lightBg);
    await proof(
        page,
        "ops#224 a dark system paints the page dark from the first frame unless light is stored",
    );
});

test("ops#224 the header switch turns dark on and off and keeps the choice after a reload", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(localPath("en", "/"));
    const header = page.getByRole("banner");
    const toggle = header.getByRole("switch", { name: "Dark theme", exact: true });
    const html = page.locator("html");
    const stored = () => page.evaluate((k) => localStorage.getItem(k), key);
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(html).toHaveAttribute("data-theme", "dark");
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(await stored()).toBe("dark");
    }
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("body")).toHaveCSS("color", darkBg);
    await page.emulateMedia({ media: "screen" });
    await proof(
        page,
        "ops#224 the header switch turns dark on and off and keeps the choice after a reload",
    );
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(await stored()).toBe("light");
});

test("ops#224 results and their tools work when the loader gets no canvas context", async ({
    page,
}) => {
    await page.addInitScript(() => {
        const real = HTMLCanvasElement.prototype.getContext as (...args: unknown[]) => unknown;
        Reflect.set(
            HTMLCanvasElement.prototype,
            "getContext",
            function (this: HTMLCanvasElement, ...args: unknown[]) {
                return args.length > 1 ? real.apply(this, args) : null;
            },
        );
    });
    await app(page, { clipboard: true });
    await pick(page, "t1-0");
    await cell(page, "t1-2").locator("[data-tool=share]").click();
    await expect(cell(page, "t1-2").locator("[data-tool=copy]")).toBeVisible();
});

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
        const v = parseInt(hex.slice(at, at + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

test("ops#224 dark accents, icons and control edges have at least 3:1 on every dark ground", () => {
    const { art, control, dotNo, dotUnknown, dotSkipped } = THEME.dark;
    const kit = readFileSync(new URL("../../.brand/ascii/znak/index.css", import.meta.url), "utf8");
    const grounds = ["bg", "surface", "tint"].map(
        (name) => kit.match(new RegExp(`--a-${name}: light-dark\\(.*, (#\\w+)\\)`))![1]!,
    );
    for (const ink of [BRAND.accent, art, control, dotNo, dotUnknown, dotSkipped])
        for (const ground of grounds) {
            const ratio = (luminance(ink) + 0.05) / (luminance(ground) + 0.05);
            expect(ratio, `${ink} on ${ground}`).toBeGreaterThanOrEqual(3);
        }
});

test("ops#224 dark pages pass WCAG 2.2 AA axe checks", async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: "dark" });
    await app(page, { clipboard: true });
    const audit = async () => {
        await expect(page.locator("body")).toHaveCSS("background-color", darkBg);
        await axe(page);
    };
    await page.goto(localPath("en", "/"));
    await audit();
    await pick(page, "t1-0");
    await audit();
    for (const path of [ROUTES.ascii, ROUTES.times, ROUTES.stats, ROUTES.terms, ROUTES.profile]) {
        await page.goto(localPath("en", path));
        await audit();
    }
    await proof(page, "ops#224 dark pages pass WCAG 2.2 AA axe checks");
});

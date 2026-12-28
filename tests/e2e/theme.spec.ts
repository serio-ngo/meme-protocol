import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BRAND, ROUTES, THEME } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";
import { app, cell, pick } from "./app.ts";

const key = "meme:theme";
const darkBg = "rgb(17, 17, 17)";
const lightBg = "rgb(252, 250, 251)";

const proof = async (page: Page, name: string) => {
    if (process.env.PROOF_DIR)
        await page.screenshot({ path: `${process.env.PROOF_DIR}/${name}.png`, fullPage: true });
};

const firstFrame = (page: Page) =>
    page.addInitScript(() => {
        const tick = () => {
            if (!document.body) return void requestAnimationFrame(tick);
            Reflect.set(window, "__first", getComputedStyle(document.body).backgroundColor);
        };
        requestAnimationFrame(tick);
    });

const first = (page: Page) => page.evaluate(() => Reflect.get(window, "__first"));

test("ops#224 a dark system paints every page dark from the first frame unless light is stored", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await firstFrame(page);
    for (const path of ["/", localPath("en", "/"), ROUTES.ascii, ROUTES.terms]) {
        await page.goto(path, { waitUntil: "networkidle" });
        expect(await first(page), path).toBe(darkBg);
        await expect(page.locator("body")).toHaveCSS("background-color", darkBg);
        await expect(page.locator("body")).toHaveCSS("color", lightBg);
        await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
    }
    await page.evaluate((k) => localStorage.setItem(k, "light"), key);
    await page.reload({ waitUntil: "networkidle" });
    expect(await first(page)).toBe(lightBg);
    await proof(
        page,
        "ops#224 a dark system paints every page dark from the first frame unless light is stored",
    );
});

test("ops#224 the header switch turns dark on and off and keeps the choice after a reload", async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 820 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(localPath("en", "/"));
    const header = page.getByRole("banner");
    const toggle = header.getByRole("switch", { name: "Dark theme", exact: true });
    const html = page.locator("html");
    const stored = () => page.evaluate((k) => localStorage.getItem(k), key);
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    const box = (await toggle.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
    );
    const brand = (await header.locator(".brand").boundingBox())!;
    expect(Math.abs(brand.y + brand.height / 2 - box.y - box.height / 2)).toBeLessThan(2);
    await toggle.click();
    for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(html).toHaveAttribute("data-theme", "dark");
        await expect(toggle).toHaveAttribute("aria-checked", "true");
        expect(await stored()).toBe("dark");
    }
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("body")).toHaveCSS("color", darkBg);
    for (const drawn of [".logo > [role=img]", ".hero > [role=img]", ".serio.on-dark"])
        await expect(page.locator(drawn)).toHaveCSS(
            "filter",
            "invert(1) hue-rotate(180deg) brightness(0.7)",
        );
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

const ink = (page: Page) =>
    page.locator(".hero canvas").evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
        const seen = new Map<string, number>();
        for (let i = 0; i < data.length; i += 4) {
            const [r, g, b, a] = data.subarray(i, i + 4);
            if (a! < 250 || Math.abs(r! - g!) > 40) continue;
            seen.set(`${r},${g},${b}`, (seen.get(`${r},${g},${b}`) ?? 0) + 1);
        }
        const top = [...seen].sort((x, y) => y[1] - x[1])[0]?.[0];
        return top?.split(",").map(Number);
    });

const near = (page: Page, hex: string) =>
    expect
        .poll(async () => {
            const got = await ink(page);
            return got?.every((v, i) => Math.abs(v - parseInt(hex.substr(1 + i * 2, 2), 16)) < 24);
        })
        .toBe(true);

test("ops#224 the open landing redraws the hero and logo when the theme changes", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator("[data-skeleton]")).toHaveCount(0);
    const logo = () =>
        page.locator(".logo canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await near(page, THEME.text);
    const light = await logo();
    await page.emulateMedia({ colorScheme: "dark" });
    await near(page, BRAND.background);
    await expect.poll(logo).not.toBe(light);
    await page.emulateMedia({ colorScheme: "light" });
    await near(page, THEME.text);
    const again = await logo();
    await page
        .getByRole("banner")
        .getByRole("switch", { name: "Ciemny motyw", exact: true })
        .click();
    await near(page, BRAND.background);
    await expect.poll(logo).not.toBe(again);
    await proof(page, "ops#224 the open landing redraws the hero and logo when the theme changes");
});

test("ops#224 a heading scrolled into view stays readable when the system theme changes", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator("[data-skeleton]")).toHaveCount(0);
    const heading = page.locator("#band-title");
    const drawn = () =>
        heading.locator("[role=img]").evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await heading.scrollIntoViewIfNeeded();
    let light = "";
    await expect.poll(async () => light === (light = await drawn())).toBe(true);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(drawn).not.toBe(light);
    await expect(heading.locator("canvas")).toHaveCount(1);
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

test("ops#224 a captioned meme downloads with the same bytes in light and in dark", async ({
    page,
    context,
}) => {
    const download = async (tab: Page, colorScheme: "light" | "dark") => {
        await tab.emulateMedia({ colorScheme });
        const source = readFileSync(new URL("../../extension/icon-128.png", import.meta.url));
        await app(tab, {
            clipboard: true,
            image: (route) => route.fulfill({ contentType: "image/png", body: source }),
        });
        await pick(tab, "t1-0");
        const meme = cell(tab, "t1-0");
        await meme.locator("[data-tool=edit]").click();
        await meme.locator(".caption-input").fill("words");
        await meme.locator("[data-tool=done]").click();
        await meme.locator("[data-tool=share]").click();
        const file = tab.waitForEvent("download");
        await meme.locator("[data-tool=download]").click();
        return readFileSync((await (await file).path())!);
    };
    const light = await download(page, "light");
    const dark = await download(await context.newPage(), "dark");
    expect(dark.equals(light)).toBe(true);
});

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
        const v = parseInt(hex.slice(at, at + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

test("ops#224 dark accents, icons and control edges have at least 3:1 on every dark ground", () => {
    const { art, control, dotNo, dotUnknown, dotSkipped, background, card, surface } = THEME.dark;
    for (const ink of [BRAND.accent, art, control, dotNo, dotUnknown, dotSkipped])
        for (const ground of [background, card, surface]) {
            const ratio = (luminance(ink) + 0.05) / (luminance(ground) + 0.05);
            expect(ratio, `${ink} on ${ground}`).toBeGreaterThanOrEqual(3);
        }
});

test("ops#224 dark pages pass WCAG 2.2 AA axe checks", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await app(page, { clipboard: true });
    const axe = async () => {
        await expect(page.locator("body")).toHaveCSS("background-color", darkBg);
        const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();
        expect(violations).toEqual([]);
    };
    await page.goto(localPath("en", "/"));
    await axe();
    await pick(page, "t1-0");
    await axe();
    for (const path of [ROUTES.ascii, ROUTES.stats, ROUTES.terms]) {
        await page.goto(localPath("en", path));
        await axe();
    }
    await proof(page, "ops#224 dark pages pass WCAG 2.2 AA axe checks");
});

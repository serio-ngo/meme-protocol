import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BRAND, PREF, ROUTES, THEME } from "../../src/lib/config.ts";
import { localPath } from "../../src/lib/translations.ts";
import { app, axe, cell, painted, pick, proof } from "./app.ts";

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

test("ops#224 a dark system paints every page dark from the first frame unless light is stored", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await firstFrame(page);
    for (const path of [
        "/",
        localPath("en", "/"),
        ROUTES.ascii,
        ROUTES.times,
        ROUTES.terms,
        ROUTES.profile,
    ]) {
        await page.goto(path, { waitUntil: "networkidle" });
        expect(await first(page), path).toBe(darkBg);
        await expect(page.locator("body")).toHaveCSS("background-color", darkBg);
        await expect(page.locator("body")).toHaveCSS("color", lightBg);
        await expect(page.locator(`.serio [fill="${THEME.text}"]`)).toHaveCount(0);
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
    await expect(page.locator(".hero > [role=img]")).toHaveCSS(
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
        page
            .locator(".a-logo")
            .evaluate((el) => ["::before", "::after"].map((at) => getComputedStyle(el, at).color));
    const redrawn = () => expect.poll(() => painted(page, "::after")).toBeGreaterThan(0);
    const [light, dark] = [
        [darkBg, "rgb(216, 27, 96)"],
        [lightBg, "rgb(224, 48, 111)"],
    ];
    await near(page, THEME.text);
    expect(await logo()).toEqual(light);
    await redrawn();
    await page.emulateMedia({ colorScheme: "dark" });
    await near(page, BRAND.background);
    expect(await logo()).toEqual(dark);
    await redrawn();
    await page.emulateMedia({ colorScheme: "light" });
    await near(page, THEME.text);
    expect(await logo()).toEqual(light);
    await redrawn();
    await page
        .getByRole("banner")
        .getByRole("switch", { name: "Ciemny motyw", exact: true })
        .click();
    await near(page, BRAND.background);
    expect(await logo()).toEqual(dark);
    await redrawn();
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

test("ops#224 the request loader takes the new colours when the theme changes", async ({
    page,
}) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.emulateMedia({ colorScheme: "light" });
    await app(page, { set: () => held });
    await page.goto(localPath("en", "/"));
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    const loader = page.locator("#loader canvas");
    const corner = () =>
        loader.evaluate((c: HTMLCanvasElement) =>
            c.getContext("2d")!.getImageData(0, 0, 1, 1).data.slice(0, 3).join(", "),
        );
    await expect.poll(corner).toBe(lightBg.slice(4, -1));
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(corner).toBe(darkBg.slice(4, -1));
    release();
    await expect(page.locator("#choices")).toBeVisible();
    await expect(page.locator("#loader")).toBeHidden();
    await expect(loader).toHaveCount(0);
});

test("the request loader dissolves without black bars after the phone is turned", async ({
    page,
}) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.emulateMedia({ colorScheme: "light" });
    await app(page, { set: () => held });
    await page.goto(localPath("en", "/"));
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#loader canvas")).toBeVisible();
    await page.setViewportSize({ width: 820, height: 390 });
    const darkest = page.locator("#loader").evaluate(
        (box) =>
            new Promise<number>((done) => {
                let least = 255;
                const look = () => {
                    const canvas = box.querySelector("canvas");
                    if (!canvas) return done(least);
                    const { data } = canvas.getContext("2d")!.getImageData(0, 0, 20, canvas.height);
                    for (let i = 0; i < data.length; i += 4)
                        if (data[i + 3] === 255) least = Math.min(least, data[i]!);
                    requestAnimationFrame(look);
                };
                look();
            }),
    );
    release();
    expect(await darkest).toBeGreaterThan(100);
});

test("the request loader draws small letters on a phone and on a desktop", async ({ page }) => {
    await app(page, { set: () => new Promise(() => {}) });
    for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 820 });
        await page.goto(localPath("en", "/"));
        await page.locator("#text").fill("hi");
        await page.locator("#submit").click();
        const letter = await page
            .locator("#loader canvas")
            .evaluate((c: HTMLCanvasElement, cell) => (c.clientWidth / c.width) * cell, 10);
        expect(letter, `${width}`).toBeGreaterThan(4);
        expect(letter, `${width}`).toBeLessThanOrEqual(8);
    }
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

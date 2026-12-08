import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { app, cell, option, tool } from "./app.ts";

const axe = async (page: Page) =>
    expect(
        (
            await new AxeBuilder({ page })
                .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
                .analyze()
        ).violations,
    ).toEqual([]);

test("start, results, error notice, caption editing and full-size viewer pass WCAG 2.2 AA axe checks", async ({
    page,
}) => {
    await app(page, { clipboard: false });
    await page.goto("/en/intent");
    await axe(page);
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    await axe(page);
    await expect(page.locator("#snackbar-alert")).toHaveText("Copy failed");
    await axe(page);
    await cell(page, "t1-2").locator("[data-tool=edit]").click();
    await axe(page);
    await cell(page, "t1-2").locator(".caption-input").press("Escape");
    await tool(page, "t1-2", "full");
    await expect(page.locator("#viewer")).toBeVisible();
    await axe(page);
});

for (const width of [320, 390])
    test(`#199 AC7 the set switcher passes axe and fits at ${width} px while loading, failed and picked`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 820 });
        let release = () => {};
        const held = new Promise<void>((done) => (release = done));
        await app(page, {
            rounds: async (body, route) => {
                if (body.set !== "balanced") {
                    await held;
                    return route.fulfill({ status: 500, json: {} });
                }
                return route.fulfill({
                    json: { token: "t1", options: [0, 1, 2, 3].map((i) => option(i, "t1")) },
                });
            },
        });
        await page.goto("/en/intent");
        await page.locator("#text").fill("hi");
        await page.locator("#submit").click();
        await expect(page.locator("#choices")).toBeVisible();
        const second = page.locator("[data-set='1']");
        await expect(second).toHaveAttribute("data-state", "loading");
        const fits = () =>
            page
                .locator("[data-set]")
                .evaluateAll((all) =>
                    all.every((b) => b.scrollWidth <= b.clientWidth && b.clientHeight >= 44),
                );
        await axe(page);
        expect(await fits()).toBe(true);
        await second.click();
        await expect(page.locator("#set-status")).toBeVisible();
        await axe(page);
        release();
        await expect(page.locator("#set-retry")).toBeVisible();
        await axe(page);
        await page.locator("[data-set='0']").click();
        await expect(cell(page, "t1-0").locator(".tile")).toBeVisible();
        await cell(page, "t1-0").locator(".tile").press("Enter");
        await expect(page.locator("[data-set='0']")).toHaveAttribute("data-state", "done");
        await axe(page);
        expect(await fits()).toBe(true);
    });

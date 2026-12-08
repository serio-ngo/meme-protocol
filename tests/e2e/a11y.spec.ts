import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { app, cell, tool } from "./app.ts";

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

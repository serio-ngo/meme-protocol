import { expect, test, type Page } from "@playwright/test";
import { CONFIG } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, cell, stats, withModes } from "./app.ts";

const button = (page: Page, n: number) => page.locator(`[data-set='${n - 1}']`);
const alts = (page: Page) =>
    page.locator(".tile img").evaluateAll((all) => all.map((i) => (i as HTMLImageElement).alt));

async function submit(page: Page, path = "/en/intent") {
    await page.goto(path);
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
}

const pick = (page: Page, alt: string) => cell(page, alt).locator(".tile").press("Enter");

function gate() {
    let open = () => {};
    const closed = new Promise<void>((done) => (open = done));
    return { closed, open };
}

test("#199 AC1 one submit sends one request that carries all three sets", async ({ page }) => {
    const { sent } = await app(page);
    await submit(page);
    await expect(button(page, 3)).toHaveAttribute("data-state", "ready");
    expect(sent.rounds).toHaveLength(1);
    expect(sent.rounds[0]).toMatchObject({ from: 0, exclude: [] });
    expect(sent.rounds[0]).not.toHaveProperty("set");
    const seen = new Set<string>();
    for (const n of [1, 2, 3]) {
        await button(page, n).click();
        await expect(cell(page, `t${n}-0`)).toBeVisible();
        for (const alt of await alts(page)) seen.add(alt);
    }
    expect(seen.size).toBe(12);
});

test("#199 AC2 set 1 shows at once while sets 2 and 3 show a loading mark", async ({ page }) => {
    const wait = gate();
    await app(page, {
        set: async (i) => {
            if (i) await wait.closed;
        },
    });
    await submit(page);
    await expect(cell(page, "t1-0")).toBeVisible();
    await expect(button(page, 2)).toHaveAttribute("data-state", "loading");
    await expect(button(page, 2)).toHaveAccessibleName(/Literal.*Loading…/);
    await expect(button(page, 2).locator(".wait")).toBeVisible();
    await button(page, 2).click();
    await expect(page.locator("#set-status")).toHaveText("Loading…");
    await expect(page.locator("#options")).toBeHidden();
    wait.open();
    await expect(cell(page, "t2-0")).toBeVisible();
    await expect(page.locator("#set-status")).toBeHidden();
    await expect(page.locator("#snackbar-status")).toHaveText(COPY.en.flow.done);
    await expect(button(page, 3)).toHaveAttribute("data-state", "ready");
});

test("#199 AC2 a failed set marks the later set failed and Try again restarts the chain there", async ({
    page,
}) => {
    let fail = true;
    const wait = gate();
    const { sent } = await app(page, {
        set: async (i) => {
            if (!fail && i === 1) await wait.closed;
            return fail && i === 1 ? "break" : undefined;
        },
    });
    await submit(page);
    await expect(button(page, 3)).toHaveAttribute("data-state", "failed");
    await expect(button(page, 2)).toHaveAccessibleName(/Literal.*Try again/);
    expect(sent.rounds).toHaveLength(1);
    await button(page, 3).click();
    await expect(page.locator("#set-retry")).toBeVisible();
    fail = false;
    await page.locator("#set-retry").click();
    await expect(page.locator("#set-status")).toHaveText("Loading…");
    wait.open();
    await expect(cell(page, "t3-0")).toBeVisible();
    expect(sent.rounds).toHaveLength(2);
    expect(sent.rounds[1]).toMatchObject({ from: 1, exclude: [0, 1, 2, 3].map((i) => `t1-${i}`) });
    await expect(button(page, 2)).toHaveAttribute("data-state", "ready");
});

test("#199 AC3 each picked set is its own round and the answer reaches every picked round", async ({
    page,
}) => {
    const { sent } = await app(page);
    await submit(page);
    await pick(page, "t1-0");
    await expect(page.locator("#atypical")).toBeVisible();
    await button(page, 2).click();
    await expect(cell(page, "t2-3")).toBeVisible();
    await pick(page, "t2-3");
    await expect(cell(page, "t2-3")).toHaveAttribute("data-mark", "human");
    expect(sent.choices).toMatchObject([
        { token: "t1", asset_id: "t1-0" },
        { token: "t2", asset_id: "t2-3" },
    ]);
    await page.locator("[data-atypical=yes]").click();
    await expect(page.locator("[data-atypical=yes]")).toHaveAttribute("aria-pressed", "true");
    expect(sent.answers).toEqual([
        { receipt: "r-t1", atypical: "yes" },
        { receipt: "r-t2", atypical: "yes" },
    ]);
});

test("#199 AC3 a set picked while the answer is being saved gets the answer too", async ({
    page,
}) => {
    const wait = gate();
    const { sent } = await app(page, {
        answers: async () => (await wait.closed, 200),
    });
    await submit(page);
    await pick(page, "t1-0");
    await page.locator("[data-atypical=yes]").click();
    await expect.poll(() => sent.answers.length).toBe(1);
    await button(page, 2).click();
    await pick(page, "t2-3");
    await expect(button(page, 2)).toHaveAttribute("data-state", "done");
    wait.open();
    await expect.poll(() => sent.answers.length).toBe(2);
    expect(sent.answers).toEqual([
        { receipt: "r-t1", atypical: "yes" },
        { receipt: "r-t2", atypical: "yes" },
    ]);
});

test("#199 AC3 a set whose pick was in flight when the answer was given still gets the answer", async ({
    page,
}) => {
    const wait = gate();
    const { sent } = await app(page, {
        choices: async (body) => {
            if (body.token === "t2") await wait.closed;
        },
    });
    await submit(page);
    await pick(page, "t1-0");
    await expect(button(page, 2)).toHaveAttribute("data-state", "ready");
    await button(page, 2).click();
    await pick(page, "t2-3");
    await expect.poll(() => sent.choices.length).toBe(2);
    await button(page, 1).click();
    await page.locator("[data-atypical=yes]").click();
    await expect.poll(() => sent.answers.length).toBe(1);
    wait.open();
    await expect.poll(() => sent.answers.length).toBe(2);
    expect(sent.answers).toEqual([
        { receipt: "r-t1", atypical: "yes" },
        { receipt: "r-t2", atypical: "yes" },
    ]);
});

test("#199 AC3 an expired set is not owed again and the other answers and the preference are kept", async ({
    page,
}) => {
    const { sent } = await app(page, {
        answers: (body) => (body.receipt === "r-t1" ? 410 : 200),
    });
    await submit(page);
    await pick(page, "t1-0");
    await button(page, 2).click();
    await pick(page, "t2-3");
    await page.locator("[data-atypical=yes]").click();
    await expect(page.locator("#snackbar-alert")).toHaveText(COPY.en.flow.expired);
    await expect(page.locator("[data-atypical=yes]")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain("yes");
    await page.locator("[data-atypical=no]").click();
    await expect(page.locator("[data-atypical=no]")).toHaveAttribute("aria-pressed", "true");
    expect(sent.answers).toEqual([
        { receipt: "r-t1", atypical: "yes" },
        { receipt: "r-t2", atypical: "yes" },
    ]);
});

test("#199 AC4 a pick cannot be changed and the other sets stay reachable", async ({ page }) => {
    const { sent } = await app(page);
    await submit(page);
    await pick(page, "t1-2");
    await expect(cell(page, "t1-2")).toHaveAttribute("data-mark", "human");
    await cell(page, "t1-3").locator(".tile").click({ force: true });
    await expect(cell(page, "t1-2")).toHaveAttribute("data-mark", "human");
    expect(sent.choices).toHaveLength(1);
    await button(page, 3).click();
    await expect(cell(page, "t3-0")).toBeVisible();
    await button(page, 1).click();
    await expect(cell(page, "t1-2")).toHaveAttribute("data-mark", "human");
    await expect(cell(page, "t1-3").locator(".tile")).toHaveAttribute("aria-disabled", "true");
});

test("#199 AC5 an unpicked set opens the selection and a picked set opens its result", async ({
    page,
}) => {
    await app(page);
    await submit(page);
    await pick(page, "t1-1");
    await expect(page.locator("#choices")).toHaveClass(/picked/);
    await button(page, 2).click();
    await expect(cell(page, "t2-0")).toBeVisible();
    await expect(page.locator("#choices")).not.toHaveClass(/picked/);
    await expect(page.locator("#atypical")).toBeHidden();
    await expect(cell(page, "t2-0").locator(".tile")).not.toHaveAttribute("aria-disabled", "true");
    await button(page, 1).click();
    await expect(page.locator("#choices")).toHaveClass(/picked/);
    await expect(page.locator("#atypical")).toBeVisible();
    await expect(page.locator(".cell").first()).toHaveAttribute("data-mark", "human");
    await button(page, 3).click();
    await expect(page.locator("#choices")).not.toHaveClass(/picked/);
});

test.describe("#199 AC6 screen and set changes animate", () => {
    const count = () => {
        const original = document.startViewTransition.bind(document);
        let moves = 0;
        Object.defineProperty(window, "moves", { get: () => moves });
        document.startViewTransition = (change?: ViewTransitionUpdateCallback) => (
            moves++,
            original(change)
        );
    };
    const moves = (page: Page) =>
        page.evaluate(() => (window as unknown as { moves: number }).moves);

    test("set and screen changes use a view transition of the configured length", async ({
        page,
    }) => {
        await page.addInitScript(count);
        await app(page);
        await submit(page);
        expect(await moves(page)).toBe(0);
        await button(page, 2).click();
        await expect.poll(() => moves(page)).toBe(1);
        await expect(cell(page, "t2-0")).toHaveCSS("view-transition-name", "m-t2-0");
        await pick(page, "t2-0");
        await expect.poll(() => moves(page)).toBe(2);
        await expect(page.locator("#choices")).toHaveClass(/picked/);
        expect(
            await page.evaluate(() =>
                getComputedStyle(document.documentElement).getPropertyValue("--switch"),
            ),
        ).toBe(`${CONFIG.SWITCH_MS}ms`);
    });

    test.describe("with reduced motion", () => {
        test.use({ reducedMotion: "reduce" });
        test("switching is instant", async ({ page }) => {
            await page.addInitScript(count);
            await app(page);
            await submit(page);
            await expect(button(page, 3)).toHaveAttribute("data-state", "ready");
            expect(
                await button(page, 2).evaluate((b) => {
                    (b as HTMLElement).click();
                    return b.ariaCurrent;
                }),
            ).toBe("true");
            await pick(page, "t2-0");
            await expect(page.locator("#choices")).toHaveClass(/picked/);
            expect(await moves(page)).toBe(0);
        });
    });
});

test("#199 AC7 the active and picked sets are marked and named in English and Polish", async ({
    page,
}) => {
    await app(page);
    await submit(page);
    await expect(page.getByRole("navigation", { name: COPY.en.flow.sets })).toBeVisible();
    await expect(button(page, 1)).toHaveAttribute("aria-current", "true");
    await expect(button(page, 2)).not.toHaveAttribute("aria-current");
    await button(page, 2).focus();
    await page.keyboard.press("Enter");
    await expect(button(page, 2)).toHaveAttribute("aria-current", "true");
    await expect(button(page, 1)).not.toHaveAttribute("aria-current");
    await page.keyboard.press("Tab");
    await expect(button(page, 3)).toBeFocused();
    await pick(page, "t2-0");
    await expect(button(page, 2)).toHaveAccessibleName(
        new RegExp(`${COPY.en.flow.literal}.*${COPY.en.flow.done}`),
    );
    await expect(button(page, 2).locator("svg")).toBeVisible();

    await submit(page, "/intent");
    const pl = COPY.pl.flow;
    await expect(page.getByRole("navigation", { name: pl.sets })).toBeVisible();
    await expect(button(page, 1)).toHaveAccessibleName(new RegExp(pl.balanced));
    await expect(button(page, 2)).toHaveAccessibleName(new RegExp(pl.literal));
    await expect(button(page, 3)).toHaveAccessibleName(new RegExp(pl.abstract));
    await expect(button(page, 1)).toHaveAttribute("aria-current", "true");
});

test("#199 AC8 the old extra controls are gone from the screen", async ({ page }) => {
    await app(page);
    await submit(page);
    await expect(page.locator("#pick-row > *")).toHaveCount(1);
    await expect(page.locator("#pick-row .rights")).toBeVisible();
});

test("#199 a random set shows the no-AI-pick notice before the pick, a model set does not", async ({
    page,
}) => {
    await app(page, { set: (i) => ({ random: i === 1 }) });
    await submit(page);
    await expect(page.locator("#random")).toBeHidden();
    await button(page, 2).click();
    await expect(cell(page, "t2-0")).toBeVisible();
    await expect(page.locator("#random")).toBeVisible();
    await button(page, 3).click();
    await expect(cell(page, "t3-0")).toBeVisible();
    await expect(page.locator("#random")).toBeHidden();
});

test("#199 the global count never goes backwards when switching between picked sets", async ({
    page,
}) => {
    await app(page);
    await submit(page);
    await pick(page, "t1-0");
    await expect(page.locator("#stats-compared")).toHaveText("1");
    await button(page, 2).click();
    await expect(cell(page, "t2-0")).toBeVisible();
    await pick(page, "t2-0");
    await expect(page.locator("#stats-compared")).toHaveText("2");
    await button(page, 1).click();
    await expect(button(page, 1)).toHaveAttribute("aria-current", "true");
    await expect(page.locator("#stats-compared")).toHaveText("2");
});

test("#199 a retry after a break in the middle asks only for the missing sets and excludes the shown ones", async ({
    page,
}) => {
    let fail = true;
    const { sent } = await app(page, { set: (i) => (fail && i === 2 ? "break" : undefined) });
    await submit(page);
    await expect(button(page, 3)).toHaveAttribute("data-state", "failed");
    await expect(button(page, 2)).toHaveAttribute("data-state", "ready");
    await button(page, 3).click();
    fail = false;
    await page.locator("#set-retry").click();
    await expect(cell(page, "t3-0")).toBeVisible();
    expect(sent.rounds[1]).toMatchObject({
        from: 2,
        exclude: ["t1", "t2"].flatMap((t) => [0, 1, 2, 3].map((i) => `${t}-${i}`)),
    });
});

test("#199 the chart keeps the newer votes when an older answer reply arrives after it", async ({
    page,
}) => {
    const wait = gate();
    const reply = (votes: number, same: number) => ({
        stats: withModes({
            ...stats,
            rounds: 2,
            votes,
            groups: { ...stats.groups, yes: { rounds: 4, same, different: 4 - same } },
        }),
    });
    await app(page);
    await page.route("**/api/answers", async (route) => {
        const old = route.request().postDataJSON().receipt === "r-t1";
        if (old) await wait.closed;
        return route.fulfill({ json: reply(old ? 1 : 2, old ? 1 : 2) });
    });
    await submit(page);
    await pick(page, "t1-0");
    await button(page, 2).click();
    await pick(page, "t2-0");
    await page.locator("[data-atypical=yes]").click();
    await expect.poll(() => page.locator("#atypical[aria-busy]").count()).toBe(1);
    wait.open();
    await expect(page.locator("#atypical[aria-busy]")).toHaveCount(0);
    await expect(page.locator("#yes-percent")).toHaveText("50%");
});

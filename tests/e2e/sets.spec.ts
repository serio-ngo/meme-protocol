import { expect, test, type Page, type Route } from "@playwright/test";
import { CONFIG, SETS, type SetType } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, cell, option } from "./app.ts";

const token = (body: Record<string, unknown>) => `t${SETS.indexOf(body.set as SetType) + 1}`;
const reply = (body: Record<string, unknown>, route: Route) =>
    route.fulfill({
        json: { token: token(body), options: [0, 1, 2, 3].map((i) => option(i, token(body))) },
    });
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

test("#199 AC1 one submit requests three sets in order, each excluding every earlier meme", async ({
    page,
}) => {
    const { sent } = await app(page, { rounds: reply });
    await submit(page);
    await expect.poll(() => sent.rounds.length).toBe(3);
    expect(sent.rounds.map((r) => r.set)).toEqual([...SETS]);
    expect(sent.rounds.map((r) => (r.exclude as string[]).length)).toEqual([0, 4, 8]);
    expect(sent.rounds[2]!.exclude).toEqual([
        ...[0, 1, 2, 3].map((i) => `t1-${i}`),
        ...[0, 1, 2, 3].map((i) => `t2-${i}`),
    ]);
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
        rounds: async (body, route) => {
            if (body.set !== "balanced") await wait.closed;
            return reply(body, route);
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
    const { sent } = await app(page, {
        rounds: (body, route) =>
            fail && body.set === "literal"
                ? route.fulfill({ status: 500, json: {} })
                : reply(body, route),
    });
    await submit(page);
    await expect(button(page, 3)).toHaveAttribute("data-state", "failed");
    await expect(button(page, 2)).toHaveAccessibleName(/Literal.*Try again/);
    expect(sent.rounds.map((r) => r.set)).toEqual(["balanced", "literal"]);
    await button(page, 3).click();
    await expect(page.locator("#set-retry")).toBeVisible();
    fail = false;
    await page.locator("#set-retry").click();
    await expect(page.locator("#set-status")).toHaveText("Loading…");
    await expect(cell(page, "t3-0")).toBeVisible();
    expect(sent.rounds.map((r) => (r.exclude as string[]).length)).toEqual([0, 4, 4, 8]);
    await expect(button(page, 2)).toHaveAttribute("data-state", "ready");
});

test("#199 AC3 each picked set is its own round and the answer reaches every picked round", async ({
    page,
}) => {
    const { sent } = await app(page, { rounds: reply });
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
        rounds: reply,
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
        rounds: reply,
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
        rounds: reply,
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
    const { sent } = await app(page, { rounds: reply });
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
    await app(page, { rounds: reply });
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
        await app(page, { rounds: reply });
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
            await app(page, { rounds: reply });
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
    await app(page, { rounds: reply });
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
    await app(page, { rounds: reply });
    await submit(page);
    await expect(page.locator("#pick-row > *")).toHaveCount(1);
    await expect(page.locator("#pick-row .rights")).toBeVisible();
});

test("#199 a random set shows the no-AI-pick notice before the pick, a model set does not", async ({
    page,
}) => {
    await app(page, {
        rounds: (body, route) =>
            route.fulfill({
                json: {
                    token: token(body),
                    options: [0, 1, 2, 3].map((i) => option(i, token(body))),
                    random: body.set === "literal",
                },
            }),
    });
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
    await app(page, { rounds: reply });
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

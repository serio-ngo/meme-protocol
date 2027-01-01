import { expect, test, type Page } from "@playwright/test";
import { LIFE, LIFE_URL, PREF } from "../../src/lib/config.ts";
import { COPY, localPath } from "../../src/lib/translations.ts";
import { d1 } from "../d1.ts";
import { app, axe, cell, history, proof } from "./app.ts";

const signs = d1({ after() {} } as unknown as Parameters<typeof d1>[0])
    .rows("SELECT json_extract(text, '$[0]') AS name, cells FROM signs WHERE type = 'daily'")
    .map(({ name, cells }) => ({ name: String(name), cells: String(cells) }));
const sign = signs[0]!;
const day = LIFE.signMs;
const { life, flow } = COPY.pl;
const date = (ms: number, language = "pl") =>
    new Date(ms - 1).toLocaleDateString(language, { day: "numeric", month: "long" });

type Reply = { status?: number; json?: object };

async function open(
    page: Page,
    reply: (body: Record<string, unknown>, n: number) => Reply | Promise<Reply>,
) {
    const asked: Record<string, unknown>[] = [];
    const shared = await app(page);
    await page.route(LIFE_URL, async (route) => {
        const body = route.request().postDataJSON();
        asked.push(body);
        await route.fulfill({ json: {}, ...(await reply(body, asked.length)) });
    });
    return { asked, ...shared };
}

const state = (dies: number, more: object = {}) => ({
    json: { day: 6, ...sign, born: 0, dies, round: "round-1", ...more },
});

const places = (page: Page) =>
    page.evaluate(() =>
        ["h1", ".compose", "#terms-note", "#life", ".landing"].map((at) => {
            const { x, y, width, height } = document.querySelector(at)!.getBoundingClientRect();
            return [x, y + scrollY, width, height].map(Math.round);
        }),
    );

for (const width of [320, 390, 1280])
    test(`at ${width} px the row stands under the terms line, and a late, failed or missing picture and every name move nothing`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        let release: (reply: Reply) => void = () => {};
        const { asked } = await open(page, () => new Promise((resolve) => (release = resolve)));
        const button = page.locator("#life button");
        let empty: number[][] = [];
        for (const reply of [{ status: 503 }, {}, state(Date.now() + 2 * day)] as Reply[]) {
            const before = asked.length;
            await page.goto("/");
            await page.evaluate(() => document.fonts.ready);
            await page.locator("#terms-note").scrollIntoViewIfNeeded();
            await expect.poll(() => asked.length).toBe(before + 1);
            empty = await places(page);
            expect(empty[3]![1]).toBeGreaterThan(empty[2]![1]! + empty[2]![3]!);
            await expect(button).toBeHidden();
            const answered = page.waitForResponse(`**${LIFE_URL}`);
            release(reply);
            await (await answered).finished();
            await expect(button).toBeVisible({ visible: "json" in reply });
            await expect(page.locator("#snackbar")).not.toHaveClass(/open/);
            expect(await places(page)).toEqual(empty);
        }
        for (const language of ["pl", "en"] as const) {
            await page.goto(localPath(language, "/"));
            const { fades, thanks } = COPY[language].life;
            const texts = [fades, thanks].map((text) =>
                text.replace("{date}", date(Date.UTC(2027, 8, 30), language)),
            );
            const heights = await page.locator("#life").evaluate(
                (row, [names, sentences, cells]) => {
                    row.querySelector("pre")!.textContent = cells;
                    return names.flatMap((name) =>
                        sentences.map((text, i) => {
                            row.querySelector("strong")!.textContent = name;
                            row.querySelector("p")!.textContent = text;
                            row.querySelector("button")!.hidden = i === 1;
                            return Math.round(row.getBoundingClientRect().height);
                        }),
                    );
                },
                [signs.map((s) => s.name), texts, sign.cells] as const,
            );
            expect(new Set(heights)).toEqual(new Set([empty[3]![3]]));
        }
    });

test("a picture with half of its life left shows its lower half, dots above and its last day", async ({
    page,
}) => {
    const dies = Date.now() + LIFE.fullMs / 2;
    await open(page, () => state(dies));
    await page.goto("/");
    await page.locator("#terms-note").scrollIntoViewIfNeeded();
    const row = page.getByRole("region", { name: life.title });
    await expect(row.getByText(sign.name, { exact: true })).toHaveAttribute("lang", "pl");
    await expect(row.getByRole("status")).toHaveText(life.fades.replace("{date}", date(dies)));
    const drawn = (await row.locator("pre").textContent())!;
    const half = Math.round(sign.cells.length / 2);
    expect(drawn.slice(half + 1)).toBe(sign.cells.slice(half + 1));
    expect(drawn.slice(0, half - 1)).toBe(sign.cells.slice(0, half - 1).replace(/\S/g, "·"));
    await axe(page);
    await proof(page, test.info().title);
});

test("one press sends the sign, draws more of the picture, keeps the sign in the history and thanks until the next day", async ({
    page,
}) => {
    const dies = Date.now() + 2 * day;
    let today = 6;
    const { asked } = await open(page, (body) =>
        body.token
            ? state(dies + day, { round: "round-2", receipt: "r-1" })
            : state(dies, { day: today }),
    );
    await page.goto("/");
    const row = page.locator("#life");
    const button = row.getByRole("button", { name: life.give });
    const dots = async () => ((await row.locator("pre").textContent())!.match(/·/g) ?? []).length;
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    const before = await dots();
    await button.press("Enter");
    await expect(row.getByRole("status")).toHaveText(
        life.thanks.replace("{date}", date(dies + day)),
    );
    await expect(row.getByRole("status")).toBeFocused();
    await expect(button).toBeHidden();
    expect(await dots()).toBeLessThan(before);
    expect(asked).toEqual([{}, { token: "round-1" }]);
    expect(await history(page)).toEqual([{ what: "life", name: sign.name, day: 6 }]);
    await proof(page, test.info().title);
    await page.reload();
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByRole("status")).toHaveText(life.thanks.replace("{date}", date(dies)));
    await expect(button).toBeHidden();
    today = 7;
    await page.reload();
    await row.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
});

test("a second tab opened the day before the press gives no second sign, and a reply does not take the focus from the message", async ({
    page,
    context,
}) => {
    const other = await context.newPage();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const first = await open(page, async (body) => {
        if (body.token) await held;
        return state(Date.now() + 2 * day);
    });
    const second = await open(other, () => state(Date.now() + 2 * day, { day: 5 }));
    for (const tab of [page, other]) {
        await tab.goto("/");
        await tab.locator("#life button").scrollIntoViewIfNeeded();
        await expect(tab.locator("#life button")).toBeVisible();
    }
    await page.locator("#life button").click();
    await page.locator("#text").focus();
    release();
    await expect(page.locator("#life button")).toBeHidden();
    await expect(page.locator("#text")).toBeFocused();
    await other.locator("#life button").click();
    await expect(other.locator("#life button")).toBeHidden();
    expect([first.asked, second.asked]).toEqual([
        [{}, { token: "round-1" }],
        [{}, {}],
    ]);
    expect(await history(page)).toHaveLength(1);
});

test("a failed sign offers the same sign again, and an expired one loads the present picture", async ({
    page,
}) => {
    const replies: Reply[] = [
        state(Date.now() + day),
        { status: 503 },
        { status: 410 },
        state(Date.now() + day, { name: "Kalkulator", round: "round-2" }),
    ];
    const { asked } = await open(page, (_, n) => replies[n - 1]!);
    await page.goto("/");
    const button = page.locator("#life button");
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(page.locator("#snackbar")).toHaveClass(/open/);
    await expect(button).toBeVisible();
    await page.locator("#snackbar-button").click();
    await expect(page.locator("#life strong")).toHaveText("Kalkulator");
    await expect(button).toBeVisible();
    expect(asked).toEqual([{}, { token: "round-1" }, { token: "round-1" }, {}]);
    expect(await history(page)).toEqual([]);
});

test("without an answer the shared card asks under the row, one tap answers the sign, and the card is back in the results", async ({
    page,
}) => {
    const { sent, asked } = await open(page, (body) =>
        state(Date.now() + 2 * day, body.token ? { receipt: "r-life" } : {}),
    );
    await page.goto("/");
    const button = page.locator("#life button");
    const card = page.locator("#atypical");
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    await expect(card).toBeHidden();
    await button.click();
    await expect(page.locator("#life + #atypical")).toBeVisible();
    await expect(card).toContainText(flow.localAnswer);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(card.getByRole("button", { name: flow.no, exact: true })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await expect.poll(() => sent.answers).toEqual([{ receipt: "r-life", atypical: "yes" }]);
    await proof(page, test.info().title);
    await page.locator("#text").fill("hej");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await expect(page.locator("#life")).toBeHidden();
    await expect(page.locator("#choices > #atypical:last-child")).toHaveCount(1);
    await expect(card).toBeHidden();
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await expect(card).toBeVisible();
    expect(sent.choices).toEqual([{ token: "t1", asset_id: "t1-0", atypical: "yes" }]);
    await page.evaluate((key) => {
        const kept = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(key, JSON.stringify({ ...kept, log: [] }));
    }, PREF.profile);
    await page.goto("/");
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(button).toBeHidden();
    await expect(card).toBeHidden();
    expect(asked.at(-1)).toEqual({ token: "round-1", atypical: "yes" });
    expect(sent.answers).toHaveLength(1);
});

test("the answer tapped in the results also goes to an earlier sign of life", async ({ page }) => {
    const { sent } = await open(page, (body) =>
        state(Date.now() + 2 * day, body.token ? { receipt: "r-life" } : {}),
    );
    await page.goto("/");
    const button = page.locator("#life button");
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(page.locator("#atypical")).toBeVisible();
    await page.locator("#text").fill("hej");
    await page.locator("#submit").click();
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await page.locator("#atypical").getByRole("button", { name: flow.no, exact: true }).click();
    await expect.poll(() => sent.answers.length).toBe(2);
    expect(sent.answers).toEqual(
        expect.arrayContaining([
            { receipt: "r-life", atypical: "no" },
            { receipt: "r-t1", atypical: "no" },
        ]),
    );
});

test("the landing asks for the picture once and only when the row comes near the screen", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 500 });
    const { asked } = await open(page, () => state(Date.now() + day));
    const scripts: string[] = [];
    page.on("request", (request) => scripts.push(request.url()));
    await page.goto("/", { waitUntil: "networkidle" });
    expect(asked).toEqual([]);
    await page.locator("#life").scrollIntoViewIfNeeded();
    await expect(page.locator("#life button")).toBeVisible();
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator("#life").scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([{}]);
    expect(scripts.filter((url) => /_astro\/(ascii|flow-media).*\.js/.test(url))).toEqual([]);
});

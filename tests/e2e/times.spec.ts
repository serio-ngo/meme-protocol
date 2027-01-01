import { expect, test, type Page, type Route } from "@playwright/test";
import * as v from "valibot";
import { PREF, ROUTES, SERVER, SIGN } from "../../src/lib/config.ts";
import { SignBody } from "../../src/lib/schema.ts";
import { COPY } from "../../src/lib/translations.ts";
import { proof } from "./app.ts";

const { times, flow } = COPY.pl;
const [first, last] = SIGN.years;
const [was, you, ai] = SIGN.marks;
const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="340"><rect x="30" y="40" width="420" height="260" fill="#999"/><circle cx="150" cy="170" r="60" fill="#444"/><circle cx="330" cy="170" r="60" fill="#ccc"/></svg>';
const sign = {
    id: 7,
    from: 1990,
    to: 1994,
    text: ["Walkman", "Discman", "Radio", "Adapter", "Kasety przewijano ołówkiem."],
    svg,
    ai: { pick: 2, from: 1992 },
    likes: 3,
};
const made = {
    id: 9000,
    from: 1985,
    to: 1985,
    text: ["Pager", "Telefon", "Faks", "Domofon", "Krótka wiadomość."],
    svg,
    likes: 0,
    token: "made",
};

const picture = (page: Page) => page.locator("#picture");
const name = (page: Page, stored: number) => page.locator(`#names [data-pick="${stored}"]`);
const row = (page: Page, who: string) => page.locator(`#scale [data-row="${who}"]`);
const press = (page: Page, at: string) => page.locator(at).click({ force: true });
const span = (from: number, on: { from: number; to: number } = sign) =>
    on.to === on.from ? `${from}` : `${from}–${from + on.to - on.from}`;
const line = (points: Record<number, string>) =>
    `${first} ${Array.from({ length: last - first + 1 }, (_, i) => points[first + i] ?? "-").join("")} ${last}`;

async function years(page: Page, from: number) {
    await page.locator("#from").press("Home");
    for (let year = first; year < from; year++) await page.locator("#from").press("ArrowRight");
    await page.getByRole("button", { name: times.choose, exact: true }).click();
}

async function finish(page: Page) {
    await name(page, 0).click();
    await years(page, 1992);
    await expect(page.locator("#end")).toBeVisible();
}

const memory = (page: Page, key: string) => page.evaluate((at) => localStorage.getItem(at), key);

async function open(page: Page, stored?: object, answer = "", board: object[] = []) {
    const game = { day: 6, sign, board };
    const sent: { path: string; body: Record<string, unknown> }[] = [];
    page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith(ROUTES.api))
            sent.push({ path: pathname, body: request.postDataJSON() });
    });
    if (stored)
        await page.addInitScript(
            (all) => {
                for (const [key, value] of all)
                    if (value && !localStorage.getItem(key)) localStorage.setItem(key, value);
            },
            [
                [PREF.times, JSON.stringify(stored)],
                [PREF.timesAnswer, answer],
            ] as const,
        );
    await page.route(ROUTES.times, async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
            /(<script[^>]*id="game"[^>]*>)([\s\S]*?)(<\/script>)/,
            (_, start: string, json: string, end: string) =>
                start +
                JSON.stringify({ ...game, copy: JSON.parse(json).copy }).replace(/</g, "\\u003c") +
                end,
        );
        await route.fulfill({ response, body });
    });
    expect((await page.goto(ROUTES.times))?.status()).toBe(200);
    return { game, sent };
}

const boardReply = (route: Route) =>
    route.fulfill({
        json: {
            board: [
                { user: "Ola", score: 100 },
                { user: "Ala", score: 80 },
                { user: "Jan", score: 80 },
                { user: "Ewa", score: 50 },
            ],
        },
    });

test("two browsers get the same sign of the day in 24 characters with four short names and a window as wide as the answer, and nothing is sent", async ({
    page,
    browser,
}) => {
    const other = await browser.newPage();
    const seen = [];
    for (const tab of [page, other]) {
        const sent: string[] = [];
        tab.on("request", (request) => {
            if (new URL(request.url()).pathname.startsWith(ROUTES.api)) sent.push(request.url());
        });
        const response = await tab.goto(ROUTES.times, { waitUntil: "networkidle" });
        expect(response?.status()).toBe(200);
        const game = JSON.parse((await tab.locator("#game").textContent())!);
        await expect(tab.getByRole("heading", { level: 1 })).toHaveText(times.title);
        await expect(picture(tab)).toHaveAttribute("width", String(24 * 8));
        await expect(picture(tab)).toHaveRole("img");
        await expect(picture(tab)).toHaveAccessibleName(times.what);
        const names = (game.sign.text.slice(0, 4) as string[]).sort((a, b) =>
            a.localeCompare(b, "pl"),
        );
        for (const short of names) expect(short.split(" ").length).toBeLessThanOrEqual(3);
        await expect(tab.locator("#names button")).toHaveCount(4);
        await expect(tab.locator("#names button")).toContainText(names);
        const window = (await tab.locator("#from").getAttribute("aria-valuetext"))!;
        const [from, to = from] = window.split("–").map(Number);
        expect(to! - from!).toBe(game.sign.to - game.sign.from);
        await tab.locator("#from").press("End");
        await expect(tab.locator("#from")).toHaveAttribute(
            "aria-valuetext",
            span(2005 - (to! - from!), game.sign),
        );
        expect(sent).toEqual([]);
        seen.push([game.day, game.sign.id]);
    }
    expect(seen[1]).toEqual(seen[0]);
    await proof(page, test.info().title);
    await other.close();
});

test("a wrong name first is marked with the AI's pick, the right one stays unmarked, the names are locked and a reload shows the same", async ({
    page,
}) => {
    await open(page);
    const buttons = page.locator("#names button");
    await expect(buttons).toContainText(["Adapter", "Discman", "Radio", "Walkman"]);
    await name(page, 1).click();
    for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(name(page, 1)).toHaveAttribute("data-mark", "wrong");
        await expect(name(page, 1).locator(".wrong")).toBeVisible();
        await expect(name(page, 1).locator(".mine")).toBeVisible();
        await expect(name(page, 2).locator(".ai")).toBeVisible();
        await expect(name(page, 0)).not.toHaveAttribute("data-mark", /.*/);
        for (let i = 0; i < 4; i++)
            await expect(name(page, i)).toHaveAttribute("aria-disabled", "true");
        await expect(picture(page)).toHaveAttribute("width", String(40 * 8));
        await expect(page.locator("#from")).toBeVisible();
        await expect(page.locator("#end")).toBeHidden();
    }
    await name(page, 0).click({ force: true });
    await expect(name(page, 0)).not.toHaveAttribute("data-mark", /.*/);
    await expect(name(page, 0).locator(".mine")).toBeHidden();
    await proof(page, test.info().title);
});

test("years first show the person's, the AI's and the right years on one scale and leave the names open", async ({
    page,
}) => {
    await open(page);
    await expect(page.locator("#scale")).toBeHidden();
    await years(page, 1988);
    await expect(page.locator("#from")).toBeHidden();
    for (const [who, label, from, mark] of [
        ["was", times.was, sign.from, was],
        ["you", times.you, 1988, you],
        ["ai", flow.aiPick, sign.ai.from, ai],
    ] as const) {
        await expect(row(page, who)).toContainText(label);
        await expect(row(page, who).locator(".years")).toHaveText(span(from));
        await expect(row(page, who).locator(".point")).toHaveText(mark!);
        await expect(row(page, who).locator(".point")).toHaveAttribute("aria-hidden", "true");
    }
    const axis = page.locator("#scale #axis");
    await expect(axis).toHaveAttribute("aria-hidden", "true");
    await expect(axis).toHaveText(
        line({
            [sign.from]: was!,
            1988: you!,
            [sign.ai.from]: ai!,
        }),
    );
    for (let i = 0; i < 4; i++) {
        await expect(name(page, i)).not.toHaveAttribute("aria-disabled", "true");
        await expect(name(page, i)).not.toHaveAttribute("data-mark", /.*/);
        await expect(name(page, i).locator(".ai")).toBeHidden();
    }
    await expect(picture(page)).toHaveAttribute("width", String(40 * 8));
    await expect(page.locator("#end")).toBeHidden();
    await proof(page, test.info().title);
});

test("the second answer completes the picture and shows the name, the years, the sentence and the score, also after a reload", async ({
    page,
}) => {
    const { sent } = await open(page);
    await finish(page);
    for (const reload of [false, true]) {
        if (reload) await page.reload({ waitUntil: "networkidle" });
        await expect(picture(page)).toHaveAttribute("width", String(128 * 8));
        await expect(picture(page)).toHaveAccessibleName("Walkman");
        await expect(page.locator("#end-title")).toContainText("Walkman");
        await expect(page.locator("#end-title")).toContainText("1990–1994");
        await expect(page.locator("#note")).toHaveText(sign.text[4]!);
        await expect(page.locator("#score")).toHaveText("80 / 100");
        await expect(name(page, 0)).toHaveAttribute("data-mark", "right");
        await expect(name(page, 0).locator(".right")).toBeVisible();
        await expect(name(page, 2).locator(".ai")).toBeVisible();
        for (const who of ["you", "ai"]) {
            await expect(row(page, who).locator(".years")).toHaveText(span(sign.ai.from));
            await expect(row(page, who).locator(".point")).toHaveText(you!);
        }
        await expect(page.locator("#scale #axis")).toHaveText(
            line({ [sign.from]: was!, [sign.ai.from]: you! }),
        );
    }
    expect(sent).toEqual([]);
    await proof(page, test.info().title);
});

test("a remembered username saves a finished game with one request, and the board lists it", async ({
    page,
}) => {
    await page.route(ROUTES.plays, boardReply);
    const { sent } = await open(page, { user: "Ala" }, "no");
    await expect(page.locator("#stop")).toBeVisible();
    await finish(page);
    const rows = page.locator("#board").getByRole("listitem");
    await expect(rows).toContainText(["Ola", "Ala", "Jan", "Ewa"]);
    await expect(rows).toContainText(["100", "80", "80", "50"]);
    for (const [i, place] of ["1", "2", "2", "4"].entries())
        await expect(rows.nth(i)).toHaveAttribute("value", place);
    await expect(page.locator("#save")).toBeHidden();
    await proof(page, test.info().title);
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#end")).toBeVisible();
    expect(sent).toEqual([
        {
            path: ROUTES.plays,
            body: {
                sign: 7,
                pick: 0,
                from: 1992,
                at: expect.any(Number),
                user: "Ala",
                atypical: "no",
            },
        },
    ]);
});

test("without a username nothing is sent until the form is, and Stop saving ends it", async ({
    page,
}) => {
    await page.route(ROUTES.plays, boardReply);
    const { game, sent } = await open(page);
    await finish(page);
    await expect(page.locator("#stop")).toBeHidden();
    expect(sent).toEqual([]);
    const save = page.locator("#save").getByRole("button", { name: times.save, exact: true });
    await page.locator("#save input[name=user]").fill("   ");
    await save.click();
    await page.locator("#save input[name=user]").fill("Ala");
    await page.locator("#save select[name=atypical]").selectOption("yes");
    await save.click();
    await expect(page.locator("#save")).toBeHidden();
    await expect(page.getByRole("status")).toHaveText(flow.done);
    await expect(page.getByRole("heading", { name: times.best })).toBeFocused();
    expect(await memory(page, PREF.timesAnswer)).toBe("yes");
    expect(sent.map((s) => s.body)).toEqual([
        { sign: 7, pick: 0, from: 1992, at: expect.any(Number), user: "Ala", atypical: "yes" },
    ]);
    await page.getByRole("button", { name: times.stop, exact: true }).click();
    await expect(page.locator("#stop")).toBeHidden();
    await expect(page.getByRole("heading", { name: times.when })).toBeFocused();
    expect(JSON.parse((await memory(page, PREF.times))!)).toMatchObject({ user: "" });
    expect(await memory(page, PREF.timesAnswer)).toBeNull();
    game.day = 7;
    game.sign = { ...sign, id: 8 };
    await page.reload();
    await expect(page.locator("#end")).toBeHidden();
    await finish(page);
    await expect(page.locator("#save")).toBeVisible();
    expect(sent).toHaveLength(1);
    await proof(page, test.info().title);
});

for (const [what, act, left] of [
    [
        "Stop saving",
        (page: Page) => page.getByRole("button", { name: times.stop, exact: true }).click(),
        "",
    ],
    [
        "Delete answer in another tab",
        (page: Page) => page.evaluate((key) => localStorage.removeItem(key), PREF.timesAnswer),
        "Ala",
    ],
] as const)
    test(`${what} while a game is being saved holds for the next one`, async ({ page }) => {
        let release = () => {};
        const held = new Promise<void>((done) => (release = done));
        await page.route(ROUTES.plays, async (route) => {
            await held;
            await boardReply(route);
        });
        const { sent } = await open(page, { user: "Ala" }, "yes");
        await finish(page);
        await act(page);
        release();
        await expect(page.locator("#board").getByRole("listitem")).toHaveCount(4);
        expect(sent).toHaveLength(1);
        expect(JSON.parse((await memory(page, PREF.times))!)).toMatchObject({ user: left });
        expect(await memory(page, PREF.timesAnswer)).toBeNull();
    });

test("a save that fails keeps the form and its values", async ({ page }) => {
    let tries = 0;
    await page.route(ROUTES.plays, (route) =>
        tries++ ? boardReply(route) : route.fulfill({ status: 503, json: { error: flow.retry } }),
    );
    const { sent } = await open(page);
    await finish(page);
    const user = page.locator("#save input[name=user]");
    const atypical = page.locator("#save select[name=atypical]");
    const save = page.locator("#save").getByRole("button", { name: times.save, exact: true });
    await user.fill("Ala");
    await atypical.selectOption("yes");
    await save.click();
    await expect(page.getByRole("alert")).toHaveText(flow.retry);
    await expect(user).toHaveValue("Ala");
    await expect(atypical).toHaveValue("yes");
    await proof(page, test.info().title);
    await save.click();
    await expect(page.locator("#save")).toBeHidden();
    await expect(page.locator("#snackbar-alert")).toBeEmpty();
    await expect(page.getByRole("status")).toHaveText(flow.done);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toEqual(sent[0]!.body);
});

test("a like is sent once and stays after a reload", async ({ page }) => {
    await page.route(ROUTES.likes, (route) => route.fulfill({ json: { likes: 4 } }));
    const { sent } = await open(page);
    await finish(page);
    const like = page.locator("#like");
    await expect(like).toContainText(times.like);
    await expect(like).toContainText("3");
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(like).toContainText("4");
    await press(page, "#like");
    await page.reload();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await press(page, "#like");
    await page.waitForLoadState("networkidle");
    expect(sent).toEqual([{ path: ROUTES.likes, body: { sign: 7 } }]);
    await proof(page, test.info().title);
});

test("the next sign is asked for with the small picture, its names, the window, a year and the names played, and the AI's answer comes with the one after it", async ({
    page,
}) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    let asked = 0;
    await page.route(ROUTES.signs, async (route) => {
        if (!asked++) return route.fulfill({ json: { ai: { pick: 0, from: 1991 }, next: made } });
        if (asked > 2) return;
        await held;
        await route.fulfill({
            json: { ai: { pick: 2, from: 1987 }, next: { ...made, id: 9001 } },
        });
    });
    const { sent } = await open(page, undefined, "", [{ user: "Ola", score: 100 }]);
    await finish(page);
    await expect(page.locator("#top")).toBeVisible();
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(name(page, 3)).toContainText("Domofon");
    await expect(picture(page)).toHaveAttribute("width", String(24 * 8));
    await expect(picture(page)).toHaveAccessibleName(times.what);
    await expect.poll(() => sent.length).toBe(2);
    for (const [i, on] of [sign, made].entries()) {
        const { body } = sent[i]!;
        expect(Object.keys(body).sort()).toEqual(["names", "picture", "played", "width", "year"]);
        expect(v.is(SignBody, body)).toBe(true);
        expect(body.names).toEqual(on.text.slice(0, 4));
        expect(body.width).toBe(on.to - on.from + 1);
        expect(body.played).toEqual(["Walkman"]);
        expect(body.year).toBeGreaterThanOrEqual(SIGN.made[0]);
        expect(body.year).toBeLessThanOrEqual(SIGN.made[1]);
        const lines = String(body.picture).split("\n");
        expect(lines.join("").trim()).not.toBe("");
        for (const line of lines) {
            expect(line.length).toBeLessThanOrEqual(14);
            expect(line).toBe(line.trimEnd());
        }
    }
    await name(page, 1).click();
    await years(page, 1985);
    await expect(row(page, "you").locator(".years")).toHaveText(span(made.from, made));
    await expect(row(page, "ai").locator(".a-wave--wait")).toBeVisible();
    await expect(row(page, "ai").locator(".years")).toBeHidden();
    for (const who of ["was", "you"])
        await expect(row(page, who).locator(".point")).toHaveText(was!);
    await expect(page.locator("#scale #axis")).toHaveText(line({ [made.from]: was! }));
    await expect(name(page, 2).locator(".ai")).toBeHidden();
    release();
    await expect(row(page, "ai").locator(".years")).toHaveText(span(1987, made));
    await expect(row(page, "ai").locator(".point")).toHaveText(ai!);
    await expect(page.locator("#scale #axis")).toHaveText(line({ [made.from]: was!, 1987: ai! }));
    await expect(name(page, 2).locator(".ai")).toBeVisible();
    await expect(page.locator("#score")).toBeVisible();
    await expect(page.locator("#top")).toBeHidden();
    expect(sent).toHaveLength(2);
    await page.route(ROUTES.likes, (route) => route.fulfill({ json: { likes: 1 } }));
    await page.locator("#like").click();
    await expect(page.locator("#like")).toHaveAttribute("aria-pressed", "true");
    const { id, token } = made;
    expect(sent[2]).toEqual({
        path: ROUTES.likes,
        body: { sign: id, token, ai: { pick: 2, from: 1987 } },
    });
    await proof(page, test.info().title);
    await page.reload();
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(name(page, 3)).toContainText("Domofon");
});

test("an answer given in one tab shows in the other, which allows no second try", async ({
    page,
    context,
}) => {
    const other = await context.newPage();
    await open(page);
    await open(other);
    await name(page, 1).click();
    await expect(name(other, 1)).toHaveAttribute("data-mark", "wrong");
    await expect(name(other, 0)).toHaveAttribute("aria-disabled", "true");
});

test("a failed next sign shows the retry button and leaves the finished game as it was", async ({
    page,
}) => {
    let tries = 0;
    await page.route(ROUTES.signs, (route) =>
        tries++
            ? route.fulfill({
                  json: {
                      ai: { pick: 0, from: 1991 },
                      next: { ...made, svg: '<svg xmlns="http://www.w3.org/2000/svg"><rect' },
                  },
              })
            : route.fulfill({ status: 503, json: { error: flow.retry } }),
    );
    const { sent } = await open(page);
    await finish(page);
    const next = page.locator("#next");
    await expect(next).toHaveText(times.next);
    for (const count of [1, 2]) {
        await next.click();
        await expect.poll(() => sent.length).toBe(count);
        await expect(next).toHaveText(flow.retry);
        await expect(page.locator("#end-title")).toContainText("Walkman");
        await expect(page.locator("#score")).toHaveText("80 / 100");
        await expect(picture(page)).toHaveAttribute("width", String(128 * 8));
    }
    await proof(page, test.info().title);
});

test("the birth years appear from the fifth finished game on", async ({ page, browser }) => {
    const game = { name: "Pegasus", from: 1992, to: 1996, hit: true, off: 0 };
    const other = await browser.newPage();
    for (const [tab, before] of [
        [other, 3],
        [page, 4],
    ] as const) {
        await open(tab, { games: Array(before).fill(game) });
        await finish(tab);
        if (before + 1 < SIGN.born.games) await expect(tab.locator("#born")).toBeHidden();
    }
    await expect(page.locator("#born")).toHaveText(
        new RegExp(`^${times.born} (19|20)\\d\\d–(19|20)\\d\\d$`),
    );
    await proof(page, test.info().title);
    await other.close();
});

test("the game can be finished in a browser that stores nothing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.addInitScript(() => {
        for (const method of ["getItem", "setItem", "removeItem"] as const)
            Storage.prototype[method] = () => {
                throw new DOMException("", "SecurityError");
            };
    });
    await open(page);
    await finish(page);
    await expect(page.locator("#score")).toHaveText("80 / 100");
    expect(errors).toEqual([]);
    await proof(page, test.info().title);
});

test("statistics show the game's chart and the average years off after enough saved games", async ({
    page,
}) => {
    expect((await page.goto(ROUTES.times))?.status()).toBe(200);
    const today = JSON.parse((await page.locator("#game").textContent())!);
    for (let i = 0; i < SERVER.STATS_MIN_ROUNDS; i++) {
        const data = {
            sign: today.sign.id,
            pick: 0,
            from: today.sign.from,
            at: Date.now() + i,
            user: "e2e",
        };
        expect((await page.request.post(ROUTES.plays, { data })).status()).toBe(200);
    }
    await page.goto(ROUTES.stats);
    await expect(page.getByRole("heading", { name: times.title, exact: true })).toBeVisible();
    const averages = page
        .getByRole("article")
        .locator("p")
        .filter({ hasText: /\d\D+\d/ });
    await expect(averages).toHaveCount(1);
    await expect(averages).toContainText(flow.aiPick);
    await proof(page, test.info().title);
});

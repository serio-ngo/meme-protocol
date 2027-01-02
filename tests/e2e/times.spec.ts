import { expect, test, type Page, type Route } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as v from "valibot";
import { LIFE, LIKE_URL, PREF, RETIRED_PREFS, ROUTES, SERVER, SIGN } from "../../src/lib/config.ts";
import { born } from "../../src/lib/score.ts";
import { SignBody } from "../../src/lib/schema.ts";
import { COPY, TERMS } from "../../src/lib/translations.ts";
import { app, axe, history, pick, profileOf, proof, stats } from "./app.ts";

const { times, flow } = COPY.pl;
const [first, last] = SIGN.years;
const [was, you, ai] = SIGN.marks;
const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="340"><rect x="30" y="40" width="420" height="260" fill="#999"/><circle cx="150" cy="170" r="60" fill="#444"/><circle cx="330" cy="170" r="60" fill="#ccc"/></svg>';
const sign = {
    id: 7,
    from: 1990,
    to: 2000,
    text: ["Walkman", "Discman", "Radio", "Adapter", "Kasety przewijano ołówkiem."],
    svg,
    ai: { pick: 2, from: 1992 },
    likes: 3,
    round: "round-7",
};
const made = {
    id: 9000,
    from: 1985,
    to: 1985,
    text: ["Pager", "Telefon", "Faks", "Domofon", "Krótka wiadomość."],
    svg,
    ai: { pick: 2, from: 1987 },
    likes: 0,
    round: "round-made",
};

const picture = (page: Page) => page.locator("#picture");
const name = (page: Page, stored: number) => page.locator(`#names [data-pick="${stored}"]`);
const row = (page: Page, who: string) => page.locator(`#scale [data-row="${who}"]`);
const press = (page: Page, at: string) => page.locator(at).click({ force: true });
const span = (from: number, on: { from: number; to: number } = sign) =>
    on.to === on.from ? `${from}` : `${from}–${from + on.to - on.from}`;
const line = (points: Record<number, string>) =>
    `${Array.from({ length: last - first + 1 }, (_, i) => points[first + i] ?? "-").join("")} ${first} ${last}`;

async function years(page: Page, from: number) {
    await page.locator("#from").press("Home");
    for (let year = first; year < from; year++) await page.locator("#from").press("ArrowRight");
    await page.getByRole("button", { name: times.choose, exact: true }).click();
}

const sharpen = (page: Page) => page.locator("#sharpen");

async function finish(page: Page) {
    await name(page, 0).click();
    await years(page, 1992);
    await expect(page.locator("#end")).toBeVisible();
}

const card = (page: Page) => page.getByRole("group", { name: flow.atypical });
const reply = (page: Page, value: string) => card(page).locator(`[data-atypical=${value}]`);
const bodies = (sent: { path: string; body: object }[], at: string) =>
    sent.filter(({ path }) => path === at).map(({ body }) => body);
const recorded = (route: Route) => {
    const { token, asset_id } = route.request().postDataJSON();
    return route.fulfill({
        json: {
            ai_pick: "2",
            human_pick: asset_id,
            match: false,
            receipt: `r-${token}`,
            stats,
        },
    });
};
const record = { token: sign.round, asset_id: "0", from: 1992, sharpened: 0 };
const saved = { receipt: `r-${sign.round}`, user: "Ala" };

const memory = (page: Page, key: string) => page.evaluate((at) => localStorage.getItem(at), key);

const answerOf = async (page: Page) => (await profileOf(page)).answer;
const setAnswer = (page: Page, answer: string) =>
    page.evaluate(
        ([key, value]) => {
            const stored = JSON.parse(localStorage.getItem(key) ?? "{}");
            localStorage.setItem(key, JSON.stringify({ ...stored, answer: value }));
        },
        [PREF.profile, answer] as const,
    );

const unsent = async (page: Page) =>
    JSON.parse((await memory(page, PREF.times)) ?? "{}").unsent?.map(
        ({ token }: { token: string }) => token,
    );

async function open(page: Page, stored?: object, answer = "", board: object[] = []) {
    const game = { day: 6, sign, board };
    const sent: { path: string; body: Record<string, unknown> }[] = [];
    page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith(ROUTES.api))
            sent.push({ path: pathname, body: request.postDataJSON() });
    });
    await page.context().route(ROUTES.choices, recorded);
    await page.context().route(ROUTES.answers, (route) => route.fulfill({ json: { stats } }));
    const {
        user = "",
        games = [],
        ...times
    } = (stored ?? {}) as { user?: string; games?: object[] };
    const profile = (user || games.length > 0 || answer) && {
        user,
        answer: answer || null,
        changed: 0,
        log: games.map((game) => ({ at: 1, what: "game", ...game })),
    };
    if (stored || answer)
        await page.addInitScript(
            (all) => {
                for (const [key, value] of all)
                    if (value && !localStorage.getItem(key)) localStorage.setItem(key, value);
            },
            [
                [PREF.times, stored && JSON.stringify(times)],
                [PREF.profile, profile && JSON.stringify(profile)],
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

test("the sign of the day comes in 40 characters with four names and a window as wide as the answer, and nothing is sent", async ({
    page,
}) => {
    const sent: string[] = [];
    page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith(ROUTES.api)) sent.push(request.url());
    });
    const response = await page.goto(ROUTES.times, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);
    const game = JSON.parse((await page.locator("#game").textContent())!);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(times.title);
    await expect(picture(page)).toHaveAttribute("width", String(40 * 8));
    await expect(picture(page)).toHaveRole("img");
    await expect(picture(page)).toHaveAccessibleName(times.what);
    const names = (game.sign.text.slice(0, 4) as string[]).sort((a, b) => a.localeCompare(b, "pl"));
    await expect(page.locator("#names button")).toHaveCount(4);
    await expect(page.locator("#names button")).toContainText(names);
    const window = (await page.locator("#from").getAttribute("aria-valuetext"))!;
    const [from, to = from] = window.split("–").map(Number);
    expect(to! - from!).toBe(game.sign.to - game.sign.from);
    await page.locator("#from").press("End");
    await expect(page.locator("#from")).toHaveAttribute(
        "aria-valuetext",
        span(last - (to! - from!), game.sign),
    );
    expect(sent).toEqual([]);
    await proof(page, test.info().title);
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
        await expect(picture(page)).toHaveAttribute("width", String(64 * 8));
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
        await expect(row(page, who).locator(".at")).toHaveText(mark!);
        await expect(row(page, who).locator(".at")).toHaveAttribute("aria-hidden", "true");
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
    await page.setViewportSize({ width: 320, height: 720 });
    const [box, edge, wide] = await page.evaluate(() => [
        document.querySelector("#axis")!.scrollWidth,
        document.querySelector("#scale")!.clientWidth,
        document.documentElement.scrollWidth,
    ]);
    expect(box).toBeLessThanOrEqual(edge!);
    expect(wide).toBe(320);
    for (let i = 0; i < 4; i++) {
        await expect(name(page, i)).not.toHaveAttribute("aria-disabled", "true");
        await expect(name(page, i)).not.toHaveAttribute("data-mark", /.*/);
        await expect(name(page, i).locator(".ai")).toBeHidden();
    }
    await expect(picture(page)).toHaveAttribute("width", String(64 * 8));
    await expect(page.locator("#end")).toBeHidden();
    await proof(page, test.info().title);
});

test("the second answer completes the picture and shows the name, the years, the sentence and the score, also after a reload", async ({
    page,
}) => {
    const { sent } = await open(page);
    await finish(page);
    await expect.poll(() => unsent(page)).toEqual([]);
    for (const reload of [false, true]) {
        if (reload) await page.reload({ waitUntil: "networkidle" });
        await expect(picture(page)).toHaveAttribute("width", String(128 * 8));
        await expect(picture(page)).toHaveAccessibleName("Walkman");
        await expect(page.locator("#end-title")).toContainText("Walkman");
        await expect(page.locator("#end-title")).toContainText("1990–2000");
        await expect(page.locator("#note")).toHaveText(sign.text[4]!);
        await expect(page.locator("#score")).toHaveText("91 / 100");
        await expect(page.locator("#ai-score")).toHaveText(`${flow.aiPick} 41`);
        await expect(name(page, 0)).toHaveAttribute("data-mark", "right");
        await expect(name(page, 0).locator(".right")).toBeVisible();
        await expect(name(page, 2).locator(".ai")).toBeVisible();
        for (const who of ["you", "ai"]) {
            await expect(row(page, who).locator(".years")).toHaveText(span(sign.ai.from));
            await expect(row(page, who).locator(".at")).toHaveText(you!);
        }
        await expect(page.locator("#scale #axis")).toHaveText(
            line({ [sign.from]: was!, [sign.ai.from]: you! }),
        );
    }
    expect(sent).toEqual([{ path: ROUTES.choices, body: record }]);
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
        { path: ROUTES.choices, body: { ...record, atypical: "no" } },
        { path: ROUTES.plays, body: saved },
    ]);
});

test("without a username no name is sent until the form is, and Delete username ends it and keeps the answer", async ({
    page,
}) => {
    await page.route(ROUTES.plays, boardReply);
    const { game, sent } = await open(page);
    await finish(page);
    await expect(page.locator("#stop")).toBeHidden();
    await reply(page, "yes").click();
    await expect(reply(page, "yes")).toHaveAttribute("aria-pressed", "true");
    const save = page.locator("#save").getByRole("button", { name: times.save, exact: true });
    await page.locator("#save input[name=user]").fill("   ");
    await save.click();
    expect(bodies(sent, ROUTES.plays)).toEqual([]);
    await page.locator("#save input[name=user]").fill("Ala");
    await save.click();
    await expect(page.locator("#save")).toBeHidden();
    await expect(page.getByRole("status")).toHaveText(flow.done);
    await expect(page.getByRole("heading", { name: times.best })).toBeFocused();
    expect(bodies(sent, ROUTES.plays)).toEqual([saved]);
    await page.getByRole("button", { name: times.stop, exact: true }).click();
    await expect(page.locator("#stop")).toBeHidden();
    await expect(page.getByRole("heading", { name: times.peak })).toBeFocused();
    expect(await profileOf(page)).toMatchObject({ user: "", answer: "yes" });
    game.day = 7;
    game.sign = { ...sign, id: 8, round: "round-8" };
    await page.reload();
    await expect(page.locator("#end")).toBeHidden();
    await finish(page);
    await expect(page.locator("#save")).toBeVisible();
    expect(bodies(sent, ROUTES.plays)).toHaveLength(1);
    await proof(page, test.info().title);
});

test("Delete username while a game is being saved holds for the next one", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(ROUTES.plays, async (route) => {
        await held;
        await boardReply(route);
    });
    const { sent } = await open(page, { user: "Ala" }, "yes");
    await finish(page);
    await expect.poll(() => bodies(sent, ROUTES.plays)).toEqual([saved]);
    await page.getByRole("button", { name: times.stop, exact: true }).click();
    release();
    await expect(page.locator("#board").getByRole("listitem")).toHaveCount(4);
    expect(bodies(sent, ROUTES.plays)).toHaveLength(1);
    expect(await profileOf(page)).toMatchObject({ user: "", answer: "yes" });
});

test("a save that fails keeps the form and its value", async ({ page }) => {
    let tries = 0;
    await page.route(ROUTES.plays, (route) =>
        tries++ ? boardReply(route) : route.fulfill({ status: 503, json: { error: flow.retry } }),
    );
    const { sent } = await open(page, undefined, "no");
    await finish(page);
    const user = page.locator("#save input[name=user]");
    const save = page.locator("#save").getByRole("button", { name: times.save, exact: true });
    await user.fill("Ala");
    await save.click();
    await expect(page.getByRole("alert")).toHaveText(flow.retry);
    await expect(user).toHaveValue("Ala");
    await proof(page, test.info().title);
    await save.click();
    await expect(page.locator("#save")).toBeHidden();
    await expect(page.locator("#snackbar-alert")).toBeEmpty();
    await expect(page.getByRole("status")).toHaveText(flow.done);
    expect(bodies(sent, ROUTES.plays)).toEqual([saved, saved]);
});

test("a game recorded by the server goes to today's board with its receipt", async ({ page }) => {
    const replies: [string, number][] = [];
    page.on("response", (response) => {
        const { pathname } = new URL(response.url());
        if (!pathname.startsWith(ROUTES.api)) return;
        replies.push([pathname, response.status()]);
    });
    await page.goto(ROUTES.times);
    const game = JSON.parse((await page.locator("#game").textContent())!);
    await name(page, 0).click();
    await years(page, game.sign.from);
    await page.locator("#save input[name=user]").fill("e2e");
    await page.locator("#save").getByRole("button", { name: times.save, exact: true }).click();
    await expect(page.locator("#save")).toBeHidden();
    expect(replies).toEqual([
        [ROUTES.choices, 200],
        [ROUTES.plays, 200],
    ]);
});

test("a record that failed is sent again at load with the same token, also for a game after Next", async ({
    page,
}) => {
    let down = true;
    await page.route(ROUTES.signs, (route) => route.fulfill({ json: { next: made } }));
    await page.route(ROUTES.choices, (route) =>
        down ? route.fulfill({ status: 503, json: { error: flow.retry } }) : recorded(route),
    );
    const { sent } = await open(page, undefined, "no");
    await finish(page);
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(name(page, 3)).toContainText("Domofon");
    await name(page, 1).click();
    await years(page, 1985);
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(page.locator("#end")).toBeHidden();
    const games = [
        { ...record, atypical: "no" },
        { token: made.round, asset_id: "1", from: 1985, sharpened: 0, atypical: "no" },
    ];
    await expect.poll(() => bodies(sent, ROUTES.choices)).toEqual(expect.arrayContaining(games));
    down = false;
    const before = bodies(sent, ROUTES.choices).length;
    const again = () => bodies(sent, ROUTES.choices).slice(before);
    await page.reload({ waitUntil: "networkidle" });
    await expect.poll(() => again().length).toBe(2);
    expect(again()).toEqual(expect.arrayContaining(games));
    await expect.poll(() => unsent(page)).toEqual([]);
    await page.reload({ waitUntil: "networkidle" });
    expect(again()).toHaveLength(2);
});

test("the card of the meme results asks after a finished game below the result and never floats over it", async ({
    page,
}) => {
    await open(page);
    await expect(page.locator("#atypical")).toBeHidden();
    await finish(page);
    await expect(card(page)).toBeVisible();
    for (const value of [flow.yes, flow.no, flow.unknown])
        await expect(card(page).getByRole("button", { name: value, exact: true })).toBeVisible();
    await expect(card(page)).toContainText(flow.localAnswer);
    await expect(page.locator("#forget-answer")).toBeHidden();
    await axe(page);
    await proof(page, test.info().title);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await expect(card(page).getByRole("button", { name: flow.close, exact: true })).toBeHidden();
    await expect(card(page)).toHaveCSS("position", "static");
});

test("one tap sends the answer with the finished game and remembers it", async ({ page }) => {
    const { sent } = await open(page);
    await finish(page);
    await reply(page, "yes").click();
    await expect
        .poll(() => bodies(sent, ROUTES.answers))
        .toEqual([{ receipt: saved.receipt, atypical: "yes" }]);
    await expect(reply(page, "yes")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#forget-answer")).toBeVisible();
    expect(await answerOf(page)).toBe("yes");
    await proof(page, test.info().title);
});

test("a tap while the game is being recorded still reaches it", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route(ROUTES.choices, async (route) => {
        await held;
        await recorded(route);
    });
    const { sent } = await open(page);
    await finish(page);
    await reply(page, "yes").click();
    release();
    await expect
        .poll(() => bodies(sent, ROUTES.answers))
        .toEqual([{ receipt: saved.receipt, atypical: "yes" }]);
});

test("a tap while a later game is being recorded reaches it after Next", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    let asked = 0;
    await page.route(ROUTES.signs, (route) =>
        route.fulfill({
            json: { next: { ...made, id: made.id + asked, round: `${made.round}-${asked++}` } },
        }),
    );
    await page.route(ROUTES.choices, async (route) => {
        if (route.request().postDataJSON().token !== sign.round) await held;
        await recorded(route);
    });
    const { sent } = await open(page);
    const next = page.getByRole("button", { name: times.next, exact: true });
    await finish(page);
    await next.click();
    await expect(page.locator("#end")).toBeHidden();
    await name(page, 1).click();
    await years(page, 1985);
    await reply(page, "yes").click();
    await next.click();
    await expect(page.locator("#end")).toBeHidden();
    expect(bodies(sent, ROUTES.answers)).toEqual([]);
    release();
    await expect
        .poll(() => bodies(sent, ROUTES.answers))
        .toEqual([{ receipt: `r-${made.round}-0`, atypical: "yes" }]);
});

test("an unrecorded game keeps its own answer, and a changed one is not sent with it", async ({
    page,
}) => {
    let down = true;
    await page.route(ROUTES.choices, (route) =>
        down ? route.fulfill({ status: 503, json: { error: flow.retry } }) : recorded(route),
    );
    const { sent } = await open(page, undefined, "yes");
    await finish(page);
    const choices = () => bodies(sent, ROUTES.choices);
    await expect.poll(choices).toEqual([{ ...record, atypical: "yes" }]);
    await setAnswer(page, "no");
    await page.locator("#snackbar-button").click();
    await expect.poll(choices).toHaveLength(2);
    expect(choices()[1]).toEqual(record);
    await setAnswer(page, "yes");
    down = false;
    await page.locator("#snackbar-button").click();
    await expect.poll(choices).toHaveLength(3);
    expect(choices()[2]).toEqual({ ...record, atypical: "yes" });
    await expect(page.locator("#save")).toBeVisible();
});

test("an answer goes with later games and memes, never with an earlier unrecorded game", async ({
    page,
    context,
}) => {
    let down = true;
    let asked = 0;
    await page.route(ROUTES.signs, (route) =>
        route.fulfill({
            json: { next: { ...made, id: made.id + asked, round: `${made.round}-${asked++}` } },
        }),
    );
    await page.route(ROUTES.choices, (route) =>
        down && route.request().postDataJSON().token === sign.round
            ? route.fulfill({ status: 503, json: { error: flow.retry } })
            : recorded(route),
    );
    const { sent } = await open(page);
    const next = page.getByRole("button", { name: times.next, exact: true });
    const play = async () => {
        await next.click();
        await expect(page.locator("#end")).toBeHidden();
        await name(page, 1).click();
        await years(page, 1985);
        await expect(page.locator("#end")).toBeVisible();
    };
    await finish(page);
    await play();
    await reply(page, "yes").click();
    await expect
        .poll(() => bodies(sent, ROUTES.answers))
        .toEqual([{ receipt: `r-${made.round}-0`, atypical: "yes" }]);
    await play();
    await expect
        .poll(() => bodies(sent, ROUTES.choices).at(-1))
        .toMatchObject({ token: `${made.round}-1`, atypical: "yes" });
    await expect.poll(() => unsent(page)).toEqual([sign.round]);
    down = false;
    const before = bodies(sent, ROUTES.choices).length;
    await page.reload({ waitUntil: "networkidle" });
    await expect.poll(() => bodies(sent, ROUTES.choices).slice(before)).toEqual([record]);
    expect(bodies(sent, ROUTES.answers)).toHaveLength(1);
    const other = await context.newPage();
    const memes = await app(other);
    await other.goto("/en");
    await expect.poll(() => answerOf(other)).toBe("yes");
    await pick(other, "t1-0");
    expect(memes.sent.choices.at(-1)).toMatchObject({ atypical: "yes" });
});

test("an answer deleted in memes or in the game is sent by neither", async ({ page, context }) => {
    const { game, sent } = await open(page);
    await setAnswer(page, "yes");
    const other = await context.newPage();
    const memes = await app(other);
    await other.goto("/en");
    await expect.poll(() => answerOf(other)).toBe("yes");
    await pick(other, "t1-0");
    expect(memes.sent.choices.at(-1)).toMatchObject({ atypical: "yes" });
    await other.locator("#forget-answer").click();
    await expect(other.locator("#forget-answer")).toBeHidden();
    await expect.poll(() => answerOf(page)).toBeNull();
    await page.bringToFront();
    await finish(page);
    await expect.poll(() => bodies(sent, ROUTES.choices)).toEqual([record]);
    await reply(page, "yes").click();
    await page.locator("#forget-answer").click();
    await expect(page.locator("#forget-answer")).toBeHidden();
    expect(await answerOf(page)).toBeNull();
    await expect.poll(() => answerOf(other)).toBeNull();
    await other.bringToFront();
    await pick(other, "t4-0");
    expect(memes.sent.choices.at(-1)).not.toHaveProperty("atypical");
    game.day = 7;
    game.sign = { ...sign, id: 8, round: "round-8" };
    await page.bringToFront();
    await page.reload();
    await finish(page);
    await expect
        .poll(() => bodies(sent, ROUTES.choices).at(-1))
        .toEqual({ ...record, token: "round-8" });
});

test("a like in another tab shows here and keeps the username being typed", async ({
    page,
    context,
}) => {
    await context.route(LIKE_URL, (route) => route.fulfill({ json: { likes: sign.likes + 1 } }));
    await open(page);
    await finish(page);
    await expect.poll(() => unsent(page)).toEqual([]);
    const user = page.locator("#save input[name=user]");
    await user.fill("Ala");
    const other = await context.newPage();
    await open(other);
    await other.locator("#like").click();
    await expect(page.locator("#like")).toHaveAttribute("aria-pressed", "true");
    await expect(user).toHaveValue("Ala");
    await other.evaluate((key) => localStorage.removeItem(key), PREF.times);
    await expect(page.locator("#end")).toBeHidden();
});

test("the terms notice stands under the game", async ({ page }) => {
    await page.goto(ROUTES.times);
    await expect(page.locator(".game + #terms-note")).toHaveText(
        `${flow.termsNotice} ${TERMS.pl.title}.`,
    );
    await proof(page, test.info().title);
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
    expect(bodies(sent, ROUTES.likes)).toEqual([{ sign: 7 }]);
    await proof(page, test.info().title);
});

test("the next sign is asked for with a year and the names played, opens closed again, and after the last one a new sign comes tomorrow", async ({
    page,
}) => {
    let asked = 0;
    await page.route(ROUTES.signs, (route) =>
        route.fulfill({ json: { next: asked++ ? null : made } }),
    );
    const { sent } = await open(page, undefined, "", [{ user: "Ola", score: 100 }]);
    const next = page.getByRole("button", { name: times.next, exact: true });
    await finish(page);
    await expect(page.locator("#top")).toBeVisible();
    await next.click();
    await expect(page.locator("#when")).toHaveText(times.when);
    await expect(page.locator("#end")).toBeHidden();
    await expect(picture(page)).toHaveAttribute("width", String(40 * 8));
    await expect(picture(page)).toHaveAccessibleName(times.what);
    const [body] = bodies(sent, ROUTES.signs);
    expect(v.is(SignBody, body)).toBe(true);
    expect(Object.keys(body!).sort()).toEqual(["played", "year"]);
    expect(body).toMatchObject({ played: ["Walkman"] });
    await page.reload();
    await next.click();
    expect(bodies(sent, ROUTES.signs)).toHaveLength(1);
    await expect(name(page, 3)).toContainText("Domofon");
    await name(page, 1).click();
    await years(page, 1985);
    await expect(row(page, "you").locator(".years")).toHaveText(span(made.from, made));
    await expect(row(page, "ai").locator(".years")).toHaveText(span(1987, made));
    await expect(page.locator("#scale #axis")).toHaveText(line({ [made.from]: was!, 1987: ai! }));
    await expect(name(page, 2).locator(".ai")).toBeVisible();
    for (const at of ["#top", "#share", "#save"]) await expect(page.locator(at)).toBeHidden();
    await page.route(ROUTES.likes, (route) => route.fulfill({ json: { likes: 1 } }));
    await page.locator("#like").click();
    await expect(page.locator("#like")).toHaveAttribute("aria-pressed", "true");
    expect(bodies(sent, ROUTES.likes)).toEqual([{ sign: made.id }]);
    await next.click();
    await expect(page.locator("#tomorrow")).toHaveText(times.tomorrow);
    await expect(page.locator("#tomorrow")).toBeFocused();
    await expect(next).toBeHidden();
    await expect(page.locator("#score")).toBeVisible();
    await proof(page, test.info().title);
});

test("each of the three moves works once, in any order, and sharpens the picture; the name and the years end the game", async ({
    page,
}) => {
    const { sent } = await open(page);
    await expect(sharpen(page)).toContainText("10");
    await sharpen(page).click();
    for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(picture(page)).toHaveAttribute("width", String(64 * 8));
        await expect(sharpen(page)).toHaveAttribute("aria-disabled", "true");
    }
    await sharpen(page).click({ force: true });
    await expect(picture(page)).toHaveAttribute("width", String(64 * 8));
    await axe(page);
    await years(page, sign.from);
    await expect(picture(page)).toHaveAttribute("width", String(96 * 8));
    await expect(page.locator("#end")).toBeHidden();
    await name(page, 0).click();
    await expect(picture(page)).toHaveAttribute("width", String(128 * 8));
    await expect(sharpen(page)).toBeHidden();
    await expect(page.locator("#score")).toHaveText("90 / 100");
    await expect
        .poll(() => bodies(sent, ROUTES.choices))
        .toEqual([{ ...record, from: sign.from, sharpened: 1 }]);
});

test("the last answer brings the finished picture and the score on a phone screen together, with nothing over them", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await finish(page);
    for (const at of ["#picture", "#score", "#ai-score", "#next", "#share"]) {
        await expect(page.locator(at)).toBeInViewport({ ratio: 1 });
        const free = await page.locator(at).evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect();
            const top = document.elementFromPoint(x + width / 2, y + height / 2);
            return el === top || el.contains(top);
        });
        expect(free, at).toBe(true);
    }
    await proof(page, test.info().title);
});

test("the shared text holds the points and the years off, never the name or a year", async ({
    browser,
}) => {
    const shared = times.shared
        .replace("{day}", "7")
        .replace("{points}", "91")
        .replace("{sharpened}", "0")
        .replace("{off}", "2");
    for (const phone of [false, true]) {
        const context = await browser.newContext({
            hasTouch: phone,
            isMobile: phone,
            permissions: ["clipboard-read", "clipboard-write"],
        });
        const page = await context.newPage();
        await page.addInitScript(() => {
            const share = async (data: ShareData) => void sessionStorage.setItem("s", data.text!);
            Object.defineProperty(navigator, "share", { value: share });
        });
        await open(page);
        await finish(page);
        await page.getByRole("button", { name: times.share, exact: true }).click();
        const text = () =>
            page.evaluate(
                (on) => (on ? sessionStorage.getItem("s") : navigator.clipboard.readText()),
                phone,
            );
        await expect.poll(text).toContain(shared);
        expect(await text()).not.toMatch(/Walkman|19\d\d|20\d\d/);
        if (!phone) await expect(page.getByRole("status")).toHaveText(flow.copied);
        await context.close();
    }
});

test("the run of right names ends with a wrong one and the record stays, also after a reload", async ({
    page,
}) => {
    const game = { name: "Pegasus", from: 1992, to: 1996, hit: true, off: 0 };
    await open(page, { games: [game, { ...game, hit: false }, game, game, game] });
    await name(page, 1).click();
    await years(page, 1992);
    for (const reload of [false, true]) {
        if (reload) await page.reload();
        await expect(page.locator("#run")).toHaveText("0");
        await expect(page.locator("#record")).toHaveText("3");
    }
});

test("a sign the AI made before is never opened again", async ({ page }) => {
    await page.route(ROUTES.signs, (route) => route.fulfill({ json: { next: made } }));
    const old = { ...made, text: ["Seksmisja", "a", "b", "c", "d"], token: "old", play: {} };
    const play = { pick: 0, from: 1992, at: 1 };
    await open(page, { day: 6, play, next: [old], unsent: [] });
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(name(page, 0)).toContainText("Pager");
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

test("a sign finished in another tab is not opened again", async ({ page }) => {
    const later = { ...made, id: made.id + 1, text: ["Faks", "a", "b", "c", "d"] };
    await page.route(ROUTES.signs, (route) => route.fulfill({ json: { next: later } }));
    await open(page);
    await finish(page);
    await expect.poll(() => unsent(page)).toEqual([]);
    await page.evaluate(
        ([key, done]) => {
            const next = [JSON.parse(done!)];
            const newValue = JSON.stringify({ ...JSON.parse(localStorage.getItem(key!)!), next });
            localStorage.setItem(key!, newValue);
            dispatchEvent(new StorageEvent("storage", { key, newValue }));
        },
        [PREF.times, JSON.stringify({ ...made, play: { pick: 0, from: 1985, at: 1 } })],
    );
    await page.getByRole("button", { name: times.next, exact: true }).click();
    await expect(name(page, 0)).toContainText("Faks");
});

test("a save in another tab while the next sign opens does not detach its game", async ({
    page,
}) => {
    await page.route(ROUTES.signs, (route) => route.fulfill({ status: 503, json: {} }));
    const play = { pick: 0, from: 1992, at: 1 };
    await open(page, { day: 6, play, next: [{ ...made, svg: `${svg}\n`, play: {} }], unsent: [] });
    const next = page.getByRole("button", { name: times.next, exact: true });
    await expect(next).toBeVisible();
    await page.evaluate(() => {
        const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = async function () {
            await new Promise((done) => addEventListener("opened", done, { once: true }));
            return decode.call(this);
        };
    });
    await next.click();
    await page.evaluate((key) => {
        dispatchEvent(new StorageEvent("storage", { key, newValue: localStorage.getItem(key) }));
        dispatchEvent(new Event("opened"));
    }, PREF.times);
    await expect(name(page, 3)).toContainText("Domofon");
    await name(page, 1).click();
    const kept = async () => JSON.parse((await memory(page, PREF.times))!).next[0].play;
    await expect.poll(kept).toMatchObject({ pick: 1 });
});

test("a failed next sign shows the retry button and leaves the finished game as it was", async ({
    page,
}) => {
    let tries = 0;
    await page.route(ROUTES.signs, (route) =>
        tries++
            ? route.fulfill({
                  json: {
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
        await expect.poll(() => bodies(sent, ROUTES.signs).length).toBe(count);
        await expect(next).toHaveText(flow.retry);
        await expect(page.locator("#end-title")).toContainText("Walkman");
        await expect(page.locator("#score")).toHaveText("91 / 100");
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
    await expect(page.locator("#score")).toHaveText("91 / 100");
    expect(errors).toEqual([]);
    await proof(page, test.info().title);
});

test("statistics show the game's chart with one line of right names and years off after enough games of finished days, and the days a picture lived", async ({
    page,
}) => {
    await page.goto(ROUTES.times);
    const today = JSON.parse((await page.locator("#game").textContent())!);
    execFileSync(process.execPath, [
        fileURLToPath(new URL("../../node_modules/wrangler/bin/wrangler.js", import.meta.url)),
        ...["d1", "execute", "MEME_DB", "--local", "--command"],
        `INSERT INTO rounds (token, example_id, asset_ids, display_order, ai_pick, human_pick, model, prompt_version, created_at, expires_at, answered_at, media_kind, set_type, year_off) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${SERVER.STATS_MIN_ROUNDS}) SELECT lower(hex(randomblob(16))), '${today.sign.id}', '["0","1","2","3"]', '["0","1","2","3"]', '0', '0', '${SERVER.SIGN.model}', 'e2e', 0, 0, 0, 'times', 'daily', 2 FROM n; UPDATE signs SET born = ${8 * LIFE.signMs}, dies = ${13 * LIFE.signMs} WHERE type = 'daily' AND id = 30`,
    ]);
    await page.goto(ROUTES.stats);
    await expect(page.getByRole("heading", { name: times.title, exact: true })).toBeVisible();
    const line = page
        .getByRole("article")
        .locator("p")
        .filter({ hasText: /\d+%\D+\d+%\D+\d\D+\d/ });
    await expect(line).toHaveCount(1);
    await expect(line).toHaveText(
        /^Trafione nazwy: ludzie \d+%, AI \d+%\. Średnia pomyłka w latach: ludzie [\d,]+, AI [\d,]+\.$/,
    );
    await expect(
        page.getByRole("heading", { name: COPY.pl.life.title, exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("listitem").filter({ hasText: /^Gadu-Gadu, 5 dni$/ }),
    ).toBeVisible();
    await proof(page, test.info().title);
});

test("the old answer, username and games move into one profile on the first visit and the question is asked again", async ({
    page,
    context,
}) => {
    const games = Array.from({ length: SIGN.born.games + 1 }, (_, i) => ({
        name: `game ${i}`,
        from: 1995,
        to: 1999,
        hit: true,
        off: 0,
    }));
    const old = { user: "Ala", games, day: 6, play: { pick: 0, from: 1992, at: 1 } };
    const seed = (tab: Page) =>
        tab.addInitScript(
            ([times, stored, ...answers]) => {
                if (sessionStorage.getItem("seeded")) return;
                sessionStorage.setItem("seeded", "1");
                localStorage.clear();
                localStorage.setItem(times!, stored!);
                for (const key of answers) localStorage.setItem(key, "yes");
            },
            [PREF.times, JSON.stringify(old), ...RETIRED_PREFS],
        );
    const moved = async (tab: Page) => {
        expect(await profileOf(tab)).toMatchObject({ user: "Ala", answer: null });
        expect((await profileOf(tab)).changed).toBeGreaterThan(0);
        expect(await history(tab)).toEqual(games.map((game) => ({ what: "game", ...game })));
        const left = JSON.parse((await memory(tab, PREF.times)) ?? "{}");
        expect(left).not.toHaveProperty("user");
        expect(left).not.toHaveProperty("games");
        for (const key of RETIRED_PREFS) expect(await memory(tab, key)).toBeNull();
    };
    await seed(page);
    await open(page);
    await expect(page.locator("#born")).toHaveText(`${times.born} ${born(games).join("–")}`);
    await expect(card(page)).toBeVisible();
    await expect(card(page).locator("[aria-pressed=true]")).toHaveCount(0);
    await moved(page);
    await context.clearCookies();
    const landing = await context.newPage();
    await seed(landing);
    await landing.goto("/en");
    await moved(landing);
    const first = { user: "", answer: "yes", changed: 5, log: [] };
    await landing.evaluate(
        ([key, value]) => localStorage.setItem(key!, value!),
        [PREF.profile, JSON.stringify(first)],
    );
    await landing.reload();
    expect(await profileOf(landing)).toEqual({ ...first, changed: 0, answered: 5 });
});

test("a finished game and a like each add one entry to the history, which is never sent", async ({
    page,
}) => {
    await page.route(ROUTES.likes, (route) => route.fulfill({ json: { likes: 4 } }));
    const { sent } = await open(page);
    await finish(page);
    const game = { what: "game", name: "Walkman", from: 1990, to: 2000, hit: true, off: 2 };
    expect(await history(page)).toEqual([game]);
    await page.locator("#like").click();
    await expect.poll(() => history(page)).toEqual([game, { what: "like", name: "Walkman" }]);
    await expect.poll(() => unsent(page)).toEqual([]);
    expect(JSON.stringify(sent)).not.toMatch(/"(log|what)"/);
});

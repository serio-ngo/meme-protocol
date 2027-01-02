import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, PREF, ROUTES, SERVER } from "../../src/lib/config.ts";
import { COPY } from "../../src/lib/translations.ts";
import { app, axe, history, pick, profileOf, proof } from "./app.ts";

const { flow, times } = COPY.en;
const url = `/en${ROUTES.profile}`;
const at = Date.UTC(2026, 11, 1, 12);
const pictured = { at, what: "game", from: 1990, to: 1994 };
const seeded = {
    user: "Ala",
    answer: "yes",
    changed: at,
    answered: at,
    log: [
        { at, what: "search", media: "gif", from: "text" },
        { at: at + 1, what: "pick", media: "gif", set: "literal", same: true },
        { at: at + 2, what: "pick", media: "image", set: "balanced", same: false },
        { at: at + 3, what: "pick", media: "image", set: "balanced", same: null },
        { at: at + 4, what: "copyImage", media: "image" },
        { at: at + 5, what: "copyLink", media: "gif" },
        { at: at + 6, what: "downloadStarted", media: "image" },
        { ...pictured, at: at + 7, name: "Walkman", hit: true, off: 1 },
        { ...pictured, at: at + 8, name: "Pager", hit: false, off: 4 },
        { at: at + 9, what: "like", name: "Pager" },
        { at: at + 10, what: "convert", kind: "video" },
        { at: at + 11, what: "life", name: "Kaseta", day: 3 },
    ],
};
const remote = { at: at + 60_000, what: "convert", kind: "gif" };

async function seed(page: Page, signed = false) {
    await page.goto(url);
    await page.evaluate(
        ([key, value, account, times]) => {
            localStorage.setItem(key!, value!);
            if (!account) return;
            localStorage.setItem(account, "1");
            localStorage.setItem(times!, "{}");
        },
        [PREF.profile, JSON.stringify(seeded), signed ? PREF.account : "", PREF.times],
    );
    await page.reload();
}

async function server(page: Page) {
    const api = { status: 200, held: Promise.resolve(), sent: [] as Record<string, unknown>[] };
    await page.route(`**${ROUTES.account}`, async (route) => {
        const body = route.request().postDataJSON();
        api.sent.push(body);
        await api.held;
        const json = body.remove ? {} : { profile: { ...seeded, log: [...seeded.log, remote] } };
        return route.fulfill({ status: api.status, json });
    });
    return api;
}

const stored = (page: Page) =>
    page.evaluate(
        (keys) => keys.map((key) => localStorage.getItem(key)),
        [PREF.profile, PREF.account, PREF.times],
    );

const values = (page: Page, block: string) => page.locator(`[data-block=${block}] dd:visible`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const alert = (page: Page) => page.locator("#snackbar-alert");
const ended = "Your sign-in has expired. Sign in again.";

async function fits(page: Page) {
    await page.setViewportSize({ width: 320, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
    );
    await axe(page);
}

test("the numbers, history and file equal the browser's profile, and delete clears it, with no request while signed out", async ({
    page,
}) => {
    const requests: string[] = [];
    page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (pathname.startsWith(ROUTES.api)) requests.push(pathname);
    });
    await page.goto(url);
    await expect(page.locator("[data-block] dl")).toHaveCount(4);
    await expect(page.locator("[data-block] p:visible a")).toHaveCount(4);
    await seed(page);
    await expect(values(page, "memes")).toHaveText(["1", "3", "1 of 2", "2", "1", "0"]);
    await expect(values(page, "times")).toHaveText(["2", "1", "2.5", "1"]);
    await expect(values(page, "life")).toHaveText(["1", "Kaseta"]);
    await expect(page.locator("[data-block=life] [lang=pl]")).toHaveText("Kaseta");
    await expect(values(page, "ascii")).toHaveText(["0", "0", "1"]);
    const rows = page.locator("#history li");
    await expect(rows).toHaveCount(0);
    await page.locator("#history summary").click();
    await expect(rows).toHaveCount(seeded.log.length);
    await expect(rows.first()).toContainText("Kaseta");
    await expect(rows.nth(4)).toContainText("Walkman · 1990–1994 · name right · years off: 1");
    await expect(rows.last()).toContainText(`GIF · ${flow.message}`);
    await fits(page);
    await proof(page, test.info().title);
    const download = page.waitForEvent("download");
    await button(page, "Download data").click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("znak.json");
    expect(JSON.parse(readFileSync((await file.path())!, "utf8"))).toEqual(await profileOf(page));
    await page.evaluate((key) => localStorage.setItem(key, "{}"), PREF.times);
    page.once("dialog", (dialog) => void dialog.accept());
    await button(page, "Delete profile").click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    expect(await stored(page)).toEqual([null, null, null]);
    await expect(page.locator("#user")).toHaveValue("");
    await expect(rows).toHaveCount(0);
    expect(requests).toEqual([]);
});

test("a username and answer changed here are used by the game and memes, and the other way round", async ({
    page,
}) => {
    const { sent } = await app(page);
    const answer = (value: string) => page.locator(`#atypical [data-atypical=${value}]`);
    await page.goto(url);
    await page.locator("#user").fill("Ala");
    await button(page, "Save").click();
    await answer("yes").click();
    await expect(answer("yes")).toHaveAttribute("aria-pressed", "true");
    const first = (await profileOf(page)).answered;
    expect(first).toEqual(expect.any(Number));
    await page.goto(`/en${ROUTES.times}`);
    await expect(button(page, times.stop)).toBeVisible();
    await pick(page, "t1-0");
    await expect(answer("yes")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => sent.choices[0]).toMatchObject({ atypical: "yes" });
    await answer("no").click();
    await page.goto(`/en${ROUTES.times}`);
    await button(page, times.stop).click();
    await page.goto(url);
    await expect(page.locator("#user")).toHaveValue("");
    await expect(answer("no")).toHaveAttribute("aria-pressed", "true");
    const now = await profileOf(page);
    expect(now).toMatchObject({ user: "", answer: "no" });
    expect(now.answered).toBeGreaterThan(first);
});

test("sign-in asks Google for openid only, merges once, costs one request a visit and ends only when the server agrees", async ({
    page,
}) => {
    const api = await server(page);
    await page.route(`${SERVER.ACCOUNT.issuer}/**`, (route) =>
        route.fulfill({ contentType: "text/html", body: "google" }),
    );
    await seed(page);
    const here = new URL(page.url());
    await button(page, "Sign in with Google").click();
    await page.waitForURL(`${ACCOUNT.authorize}**`);
    const asked = Object.fromEntries(new URL(page.url()).searchParams);
    const { state, nonce, ...rest } = asked;
    expect(rest).toEqual({
        client_id: ACCOUNT.client,
        redirect_uri: here.origin + url,
        response_type: "id_token",
        response_mode: "fragment",
        scope: "openid",
        prompt: "select_account",
    });
    await page.goto(`${url}#id_token=tok&state=${state}`);
    await expect(page.locator("#signed-in")).toBeVisible();
    expect(page.url()).toBe(here.origin + url);
    expect(api.sent).toEqual([{ token: "tok", nonce: expect.any(String), profile: seeded }]);
    const raw = String(api.sent[0]!.nonce);
    expect(createHash("sha256").update(raw).digest("hex")).toBe(nonce);
    expect((await history(page)).length).toBe(seeded.log.length + 1);
    await page.reload();
    await expect.poll(() => api.sent.length).toBe(2);
    await page.waitForLoadState("networkidle");
    expect(api.sent[1]).toEqual({ profile: await profileOf(page) });
    expect((await history(page)).length).toBe(seeded.log.length + 1);
    await fits(page);

    api.status = 503;
    const before = await stored(page);
    await button(page, "Sign out").click();
    await expect(alert(page)).toHaveText(flow.retry);
    page.once("dialog", (dialog) => void dialog.accept());
    await button(page, "Delete profile").click();
    await expect.poll(() => api.sent.at(-1)).toEqual({ remove: true });
    expect(await stored(page)).toEqual(before);

    api.status = 200;
    await button(page, "Sign out").dblclick();
    await expect(page.getByRole("heading", { name: "Account" })).toBeFocused();
    await expect(page.locator("#account")).not.toHaveAttribute("aria-busy", "true");
    await expect(alert(page)).toHaveText("");
    expect(api.sent.at(-1)).toMatchObject({ leave: true });
    expect(await stored(page)).toEqual([null, null, null]);

    await seed(page, true);
    await expect.poll(async () => (await history(page)).length).toBe(seeded.log.length + 1);
    page.once("dialog", (dialog) => void dialog.accept());
    await button(page, "Delete profile").click();
    await expect.poll(() => stored(page)).toEqual([null, null, null]);
    expect(api.sent.at(-1)).toEqual({ remove: true });

    api.status = 401;
    page.once("dialog", (dialog) => void dialog.accept());
    for (const name of ["Delete profile", "Sign out"]) {
        let reply = () => {};
        api.held = new Promise((done) => (reply = done));
        await seed(page, true);
        await button(page, name).click();
        reply();
        await expect(page.locator("#signed-in")).toBeHidden();
        await expect(page.locator("#account")).not.toHaveAttribute("aria-busy", "true");
        expect(await stored(page)).toEqual([JSON.stringify(seeded), null, "{}"]);
        await expect(alert(page)).toHaveText(ended);
    }

    api.status = 200;
    await seed(page, true);
    await expect.poll(async () => (await history(page)).length).toBe(seeded.log.length + 1);
    await page.evaluate((key) => localStorage.removeItem(key), PREF.account);
    await button(page, "Sign out").click();
    await expect(alert(page)).toHaveText(ended);
    expect((await history(page)).length).toBe(seeded.log.length + 1);

    api.status = 410;
    await seed(page, true);
    await expect.poll(() => stored(page)).toEqual([null, null, null]);
});

test("a signed-in visit to another page sends one request and one more after something new", async ({
    page,
}) => {
    await app(page);
    const api = await server(page);
    await seed(page, true);
    await expect.poll(() => api.sent.length).toBe(1);
    await expect.poll(async () => (await stored(page))[1]).not.toBe("1");
    const old = (key: string) => localStorage.setItem(key, "1");
    await page.goto("/en/terms");
    await page.waitForLoadState("networkidle");
    expect(api.sent).toHaveLength(1);
    await page.evaluate(old, PREF.account);
    await page.reload();
    await expect.poll(() => api.sent.length).toBe(2);
    await page.waitForLoadState("networkidle");
    const hide = () =>
        page.evaluate(() => {
            Object.defineProperty(document, "visibilityState", { value: "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
        });
    await hide();
    await page.evaluate((key) => {
        const now = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(key, JSON.stringify({ ...now, changed: Date.now() + 1 }));
    }, PREF.profile);
    await hide();
    await expect.poll(() => api.sent.length).toBe(3);
});

test("a cancelled, forged or failed return from Google leaves the profile untouched", async ({
    page,
}) => {
    const api = await server(page);
    api.status = 503;
    await seed(page);
    const back = async (fragment: string) => {
        await page.evaluate(
            (key) => sessionStorage.setItem(key, JSON.stringify({ state: "s", nonce: "n" })),
            ACCOUNT.handshake,
        );
        await page.goto("about:blank");
        await page.goto(`${url}#${fragment}`);
        await page.waitForLoadState("networkidle");
        expect(new URL(page.url()).hash).toBe("");
        expect(await stored(page)).toEqual([JSON.stringify(seeded), null, null]);
    };
    await page.goto(url);
    await back("error=access_denied&state=s");
    await expect(alert(page)).toHaveText("");
    await back("id_token=tok&state=other");
    await expect(alert(page)).toHaveText(flow.retry);
    expect(api.sent).toEqual([]);
    await back("id_token=tok&state=s");
    await expect(alert(page)).toHaveText(flow.retry);
    expect(api.sent).toHaveLength(1);
});

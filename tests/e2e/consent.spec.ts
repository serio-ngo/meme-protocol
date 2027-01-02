import { expect, test, type Page } from "@playwright/test";
import { CONSENT, PREF, ROUTES, SITE } from "../../src/lib/config.ts";
import { app, axe, cell, history, stats } from "./app.ts";

test.use({ storageState: { cookies: [], origins: [] } });
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

async function site(page: Page) {
    const google: string[] = [];
    page.on("request", (request) => {
        if (/google|doubleclick/.test(new URL(request.url()).hostname)) google.push(request.url());
    });
    await app(page);
    const local = test.info().project.use.baseURL!;
    await page.route(`${SITE}/**`, async (route) => {
        const { pathname, search } = new URL(route.request().url());
        await route.fulfill({
            response: await route.fetch({ url: local + pathname + search }),
        });
    });
    await page.route(`${SITE}/api/choices`, (route) => {
        const { asset_id, token } = route.request().postDataJSON();
        return route.fulfill({
            json: { human_pick: asset_id, ai_pick: `${token}-0`, stats, receipt: "r" },
        });
    });
    await page.route(`${CONSENT.script}**`, (route) =>
        route.fulfill({ contentType: "text/javascript", body: "" }),
    );
    return google;
}

const bar = (page: Page) => page.locator("#consent");
const choose = (page: Page, choice: "yes" | "no") =>
    bar(page).locator(`[data-consent=${choice}]`).click();

const layer = (page: Page) =>
    page.evaluate(() =>
        ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? []).map((entry) =>
            Array.from(entry),
        ),
    );

const measuring = (page: Page) =>
    page.evaluate(
        (id) => [
            typeof window.measure,
            (window as unknown as Record<string, unknown>)[`ga-disable-${id}`],
        ],
        CONSENT.analytics,
    );

test("the first visit asks without covering or moving anything", async ({ page }) => {
    const google = await site(page);
    const places = () =>
        page
            .locator(".header, #text, #submit, main h1, footer")
            .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().y));
    for (const [width, height] of [
        [375, 553],
        [320, 568],
    ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto(SITE, { waitUntil: "networkidle" });
        await expect(bar(page)).toBeVisible();
        const [yes, no] = await bar(page)
            .locator("button")
            .evaluateAll((all) =>
                (all as HTMLElement[]).map((el) => [el.className, el.offsetWidth, el.offsetHeight]),
            );
        expect(yes).toEqual(no);
        const field = (await page.locator("#text").boundingBox())!;
        expect(field.y + field.height).toBeLessThanOrEqual((await bar(page).boundingBox())!.y);
        expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
        const asked = await places();
        await bar(page).evaluate((el: HTMLElement) => (el.hidden = true));
        expect(await places()).toEqual(asked);
        await bar(page).evaluate((el: HTMLElement) => (el.hidden = false));
        await axe(page);
    }
    expect(google).toEqual([]);
});

test("no keeps Google away on every page and leaves the cookies of serio.org.pl", async ({
    page,
}) => {
    const google = await site(page);
    const shared = { name: "_ga", value: "1", domain: CONSENT.domain, path: "/" };
    await page.context().addCookies([shared]);
    await page.goto(SITE);
    await bar(page).locator("[data-consent=no]").press("Enter");
    await expect(bar(page)).toBeHidden();
    await expect(page.locator("#main")).toBeFocused();
    for (const path of ["/", ROUTES.terms, ROUTES.ascii]) {
        await page.goto(SITE + path, { waitUntil: "networkidle" });
        await expect(bar(page)).toBeHidden();
    }
    await page.reload({ waitUntil: "networkidle" });
    await expect(bar(page)).toBeHidden();
    expect(google).toEqual([]);
    expect(await page.context().cookies(SITE)).toMatchObject([shared]);
});

test("yes loads the tag once with a stripped address and sends one event per action", async ({
    page,
}) => {
    const google = await site(page);
    await page.goto(`${SITE}/?utm_source=a&private=zebra&gclid=b#zebra`);
    await choose(page, "yes");
    await page.locator("#text").fill("zebra");
    await page.locator("#submit").click();
    await cell(page, "t1-0").locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
    const sent = await layer(page);
    const events = (await history(page)).map(({ what, ...fields }: { what: string }) => [
        "event",
        what,
        { ...fields, send_to: CONSENT.analytics },
    ]);
    expect(events.map((event: unknown[]) => event[1])).toEqual(["search", "pick"]);
    expect(sent.filter(([kind]) => kind === "event")).toEqual(events);
    expect(sent.filter(([kind]) => kind === "set")).toEqual([
        [
            "set",
            {
                page_location: `${SITE}/?utm_source=a&gclid=b`,
                page_referrer: "",
                allow_google_signals: false,
                allow_ad_personalization_signals: false,
            },
        ],
    ]);
    expect(sent.filter(([kind]) => kind === "config")).toEqual([
        ["config", CONSENT.analytics],
        ["config", CONSENT.ads],
    ]);
    expect(JSON.stringify(sent)).not.toContain("zebra");
    expect(google).toEqual([CONSENT.script + CONSENT.analytics]);
    await page.evaluate((key) => {
        localStorage.setItem(key, JSON.stringify({ yes: false, until: Date.now() + 60_000 }));
        dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    }, PREF.consent);
    expect(await measuring(page)).toEqual(["undefined", true]);
});

test("withdrawal from the footer removes the cookies and stops every tab", async ({
    page,
    context,
}) => {
    const google = await site(page);
    await page.goto(SITE + ROUTES.terms);
    await choose(page, "yes");
    const other = await context.newPage();
    const otherGoogle = await site(other);
    await other.goto(SITE + ROUTES.terms);
    await expect.poll(() => measuring(other)).toEqual(["function", false]);
    await context.addCookies(
        [
            ["_ga", CONSENT.domain],
            ["_gcl_au", new URL(SITE).hostname],
        ].map(([name, domain]) => ({ name: name!, value: "1", domain: domain!, path: "/" })),
    );
    const opener = page.locator("#consent-open");
    for (const choice of ["no", "yes", "no"] as const) {
        await opener.click();
        await expect(bar(page).locator("button").first()).toBeFocused();
        await choose(page, choice);
        const yes = choice === "yes";
        if (yes) await expect(opener).toBeFocused();
        const stopped = ["undefined", undefined];
        await expect.poll(() => measuring(page)).toEqual(yes ? ["function", false] : stopped);
        await page.waitForLoadState();
        const there = yes ? ["function", false] : ["undefined", true];
        await expect.poll(() => measuring(other)).toEqual(there);
        await expect(bar(other)).toBeHidden();
    }
    expect(await context.cookies(SITE)).toEqual([]);
    const before = google.length + otherGoogle.length;
    await page.reload({ waitUntil: "networkidle" });
    await other.reload({ waitUntil: "networkidle" });
    expect(google.length + otherGoogle.length).toBe(before);
});

test("the profile page loads no tag even after yes", async ({ page }) => {
    const google = await site(page);
    await page.goto(SITE);
    await choose(page, "yes");
    await expect.poll(() => google.length).toBe(1);
    await page.goto(SITE + ROUTES.profile, { waitUntil: "networkidle" });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    await expect(bar(page)).toBeHidden();
    expect(await measuring(page)).toEqual(["undefined", undefined]);
    expect(google.length).toBe(1);
});

test("a script injected into the page does not run", async ({ page }) => {
    await page.goto(ROUTES.terms);
    const ran = await page.evaluate(() => {
        const script = document.createElement("script");
        script.textContent = "document.title = 'injected'";
        document.body.appendChild(script);
        return document.title === "injected";
    });
    expect(ran).toBe(false);
});

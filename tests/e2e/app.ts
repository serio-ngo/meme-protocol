import { readFileSync } from "node:fs";
import { test, type Page, type Request, type Route } from "@playwright/test";

export const png = readFileSync(new URL("../../extension/icon-16.png", import.meta.url));
export const stats = {
    rounds: 1,
    votes: 0,
    different: null,
    groups: Object.fromEntries(
        ["yes", "no", "unknown", "skipped"].map((k) => [k, { rounds: 0, same: 0, different: 0 }]),
    ),
};

type Options = {
    clipboard?: boolean;
    share?: "ok" | "abort";
    mime?: (i: number) => string;
    image?: (route: Route, i: number) => Promise<void> | void;
    pick?: number;
    rounds?: (body: Record<string, unknown>, route: Route) => Promise<void> | void;
    captions?: (route: Route) => Promise<void> | void;
    answers?: () => number;
};

export const option = (i: number, token: string, mime = i === 1 ? "image/gif" : "image/png") => ({
    asset_id: `${token}-${i}`,
    url: `/fixture-${i}.png`,
    alt: `${token}-${i}`,
    mime,
});

export async function app(page: Page, o: Options = {}) {
    const sent = {
        rounds: [] as Record<string, unknown>[],
        choices: [] as object[],
        activity: [] as { receipt: string; masks: number[] }[],
    };
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript(
        ([clipboard, share]) => {
            const fail = () => Promise.reject(new Error("denied"));
            const fake = {
                writeText: clipboard ? async () => {} : fail,
                write: clipboard
                    ? async (items: ClipboardItem[]) => void (await items[0]!.getType("image/png"))
                    : fail,
            };
            Object.defineProperty(navigator, "clipboard", {
                value: clipboard === null ? undefined : fake,
            });
            Object.assign(navigator, {
                canShare: () => true,
                share: () =>
                    share === "ok"
                        ? Promise.resolve()
                        : Promise.reject(new DOMException("", "AbortError")),
            });
        },
        [o.clipboard ?? null, o.share ?? "ok"] as const,
    );
    let n = 0;
    await page.route("**/*", async (route) => {
        const request: Request = route.request();
        const { pathname, origin } = new URL(request.url());
        if (origin !== new URL(test.info().project.use.baseURL!).origin) return route.abort();
        const body = () => request.postDataJSON();
        if (pathname === "/api/rounds") {
            sent.rounds.push(body());
            if (o.rounds) return o.rounds(body(), route);
            const token = `t${++n}`;
            return route.fulfill({
                json: { token, options: [0, 1, 2, 3].map((i) => option(i, token, o.mime?.(i))) },
            });
        }
        if (pathname === "/api/choices") {
            const b = body();
            sent.choices.push(b);
            return route.fulfill({
                json: {
                    human_pick: o.pick === undefined ? b.asset_id : `${b.token}-${o.pick}`,
                    ai_pick: `${b.token}-0`,
                    stats,
                    receipt: `r-${b.token}`,
                },
            });
        }
        if (pathname === "/api/answers")
            return route.fulfill({ status: o.answers?.() ?? 200, json: { stats } });
        if (pathname === "/api/captions")
            return o.captions
                ? o.captions(route)
                : route.fulfill({ json: { caption: "AI words" } });
        if (pathname === "/api/activity")
            return (sent.activity.push(body()), route.fulfill({ json: {} }));
        const fixture = pathname.match(/^\/fixture-(\d)\.png$/);
        if (fixture)
            return o.image
                ? o.image(route, Number(fixture[1]))
                : route.fulfill({ contentType: "image/png", body: png });
        return route.continue();
    });
    return { sent, errors };
}

export const cell = (page: Page, alt: string) =>
    page.locator(".cell", { has: page.locator(`img[alt="${alt}"]`) }).first();

export async function tool(page: Page, alt: string, name: string) {
    await cell(page, alt).locator("[data-tool=share]").click();
    await cell(page, alt).locator(`[data-tool=${name}]`).click();
}

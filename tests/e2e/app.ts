import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page, type Request, type Route } from "@playwright/test";
import { parse } from "valibot";
import { ACTIVITY, ASCII, LIFE_URL, PREF } from "../../src/lib/config.ts";
import { Profile } from "../../src/lib/schema.ts";

export const png = readFileSync(new URL("../../extension/icon-16.png", import.meta.url));
export const gifDelays = [100, 200, 300];
export const gif = Buffer.from(
    "R0lGODlheABQAPEAAP8AAAD/AAAA/wAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQICgADACwAAAAAeABQAAAInwABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDih1LtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv4ADCx5MuLDhw4gTK04YEAAh+QQJFAADACwAAAAAeABQAIH/AAAA/wAAAP8AAAAI3wAHCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1KtarVq1izat3KtavXr2DDvgxAtqzZs2jTql3Ltq3bt3Djyp1Lt67du3jz6t3Lt6/fv4ADCx5MuLDhw4gTK17MuLHjx5AjS55MubLly5gza97MubPnz6BDix5NurTp06hTq17NurXr17Bjy55Nu7bt27hz697Nu7fv38CDCx8eOSAAIfkECB4AAwAsAAAAAHgAUACB/wAAAP8AAAD/AAAACJ8ABQgcSLCgwYMIEypcyLChw4cQI0qcSLGixYsYM2rcyLGjx48gQ4ocSbKkyZMoU6pcybKly5cwY8qcSbOmzZs4c+rcybOnz59AgwodSrSo0aNIkypdyrSp06dQo0qdSrWq1atYs2rdyrWr169gw4odS7as2bNo06pdy7at27dw48qdS7eu3bt48+rdy7ev37+AAwseTLiw4cOIEytOGBAAOw==",
    "base64",
);
export const stats = {
    rounds: 1,
    votes: 0,
    different: null,
    groups: Object.fromEntries(
        ["yes", "no", "unknown", "skipped"].map((k) => [k, { rounds: 0, same: 0, different: 0 }]),
    ),
};

type Line = "break" | { random?: boolean; options?: (token: string) => unknown };

type Options = {
    clipboard?: boolean;
    share?: "ok" | "abort";
    mime?: (i: number) => string;
    image?: (route: Route, i: number) => Promise<void> | void;
    pick?: number;
    set?: (i: number, body: Record<string, unknown>) => Promise<Line | void> | Line | void;
    choices?: (body: Record<string, unknown>) => Promise<void>;
    answers?: (body: Record<string, unknown>) => number | Promise<number>;
};

export const option = (i: number, token: string, mime = i === 1 ? "image/gif" : "image/png") => ({
    asset_id: `${token}-${i}`,
    url: `/fixture-${i}.png`,
    alt: `${token}-${i}`,
    mime,
    caption: "",
});

export async function app(page: Page, o: Options = {}) {
    const sent = {
        rounds: [] as Record<string, unknown>[],
        aborts: 0,
        choices: [] as object[],
        answers: [] as object[],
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
                    ? async (items: ClipboardItem[]) =>
                          void Object.assign(window, {
                              __copied: await items[0]!.getType("image/png"),
                          })
                    : fail,
            };
            Object.defineProperty(navigator, "clipboard", {
                value: clipboard === null ? undefined : fake,
            });
            Object.assign(navigator, {
                canShare: () => true,
                share: (data?: ShareData) =>
                    share === "ok"
                        ? Promise.resolve(
                              void Object.assign(window, { __shared: data?.files?.[0] }),
                          )
                        : Promise.reject(new DOMException("", "AbortError")),
            });
        },
        [o.clipboard ?? null, o.share ?? "ok"] as const,
    );
    let n = 0;
    await page.exposeFunction("__line", async (body: Record<string, unknown>, i: number) => {
        if (i === body.from) sent.rounds.push(body);
        const out = await o.set?.(i, body);
        if (out === "break") return null;
        const token = `t${++n}`;
        const options = out?.options
            ? out.options(token)
            : [0, 1, 2, 3].map((j) => option(j, token, o.mime?.(j)));
        return JSON.stringify({ set: i, token, options, random: out?.random === true });
    });
    await page.exposeFunction("__abort", () => void sent.aborts++);
    await page.addInitScript(() => {
        type Hooks = {
            __line: (b: unknown, i: number) => Promise<string | null>;
            __abort: () => void;
        };
        const hooks = window as unknown as Hooks;
        const real = window.fetch.bind(window);
        window.fetch = (input, init) => {
            if (!String(input).endsWith("/api/rounds")) return real(input, init);
            const body: { from: number } = JSON.parse(String(init?.body));
            const signal = init?.signal;
            const stream = new ReadableStream<Uint8Array>({
                async start(controller) {
                    signal?.addEventListener(
                        "abort",
                        () => (controller.error(signal.reason), hooks.__abort()),
                        { once: true },
                    );
                    for (let i = body.from; i < 3; i++) {
                        const line = await hooks.__line(body, i);
                        if (signal?.aborted) return;
                        if (line === null) return controller.error(new TypeError("broken"));
                        controller.enqueue(new TextEncoder().encode(line + "\n"));
                    }
                    controller.close();
                },
            });
            return Promise.resolve(new Response(stream));
        };
    });
    await page.route("**/*", async (route) => {
        const request: Request = route.request();
        const { pathname, origin } = new URL(request.url());
        if (origin !== new URL(test.info().project.use.baseURL!).origin) return route.abort();
        const body = () => request.postDataJSON();
        if (pathname === "/api/choices") {
            const b = body();
            sent.choices.push(b);
            await o.choices?.(b);
            return route.fulfill({
                json: {
                    human_pick: o.pick === undefined ? b.asset_id : `${b.token}-${o.pick}`,
                    ai_pick: `${b.token}-0`,
                    stats: {
                        ...stats,
                        groups: {
                            ...stats.groups,
                            yes: { rounds: 0, same: sent.choices.length, different: 0 },
                        },
                    },
                    receipt: `r-${b.token}`,
                },
            });
        }
        if (pathname === "/api/answers") {
            sent.answers.push(body());
            return route.fulfill({ status: (await o.answers?.(body())) ?? 200, json: { stats } });
        }
        if (pathname === LIFE_URL) return route.fulfill({ json: {} });
        if (pathname === "/api/activity")
            return (sent.activity.push(body()), route.fulfill({ json: {} }));
        const fixture = pathname.match(/^\/fixture-(\d)\.png$/);
        if (fixture)
            return o.image
                ? o.image(route, Number(fixture[1]))
                : route.fulfill(
                      Number(fixture[1]) === 1
                          ? { contentType: "image/gif", body: gif }
                          : { contentType: "image/png", body: png },
                  );
        return route.continue();
    });
    return { sent, errors };
}

export const proof = async (page: Page, name: string) => {
    if (process.env.PROOF_DIR)
        await page.screenshot({ path: `${process.env.PROOF_DIR}/${name}.png`, fullPage: true });
};

export const painted = (page: Page, part: "::before" | "::after") =>
    page
        .getByRole("banner")
        .locator(".a-logo")
        .evaluate((logo, at) => {
            const canvas = logo.querySelector("canvas");
            if (!canvas?.width) return 0;
            const rgb = getComputedStyle(logo, at).color.match(/\d+/g)!.map(Number);
            const { data } = canvas
                .getContext("2d")!
                .getImageData(0, 0, canvas.width, canvas.height);
            let hits = 0;
            for (let i = 0; i < data.length; i += 4)
                if (data[i + 3]! > 200 && rgb.every((v, c) => Math.abs(data[i + c]! - v) < 8))
                    hits++;
            return hits;
        }, part);

export const profileOf = (page: Page) =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), PREF.profile);

export const history = async (page: Page) => {
    const now = await profileOf(page);
    if (now.log) parse(Profile, now);
    return (now.log ?? []).map(({ at, ...entry }: { at: unknown }) => {
        expect(at).toEqual(expect.any(Number));
        return entry;
    });
};

export const bits = (...names: (keyof typeof ACTIVITY)[]) =>
    names.reduce((m, n) => m | (1 << ACTIVITY[n]), 0);

export async function pick(page: Page, alt: string) {
    await page.goto("/en");
    await page.locator("#text").fill("hi");
    await page.locator("#submit").click();
    await expect(page.locator("#choices")).toBeVisible();
    await cell(page, alt).locator(".tile").press("Enter");
    await expect(page.locator("#atypical")).toBeVisible();
}

export const axe = async (page: Page) =>
    expect(
        (
            await new AxeBuilder({ page })
                .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
                .analyze()
        ).violations,
    ).toEqual([]);

export const cell = (page: Page, alt: string) =>
    page.locator(".cell", { has: page.locator(`img[alt="${alt}"]`) }).first();

export async function tool(page: Page, alt: string, name: string) {
    await cell(page, alt).locator("[data-tool=share]").click();
    await cell(page, alt).locator(`[data-tool=${name}]`).click();
}

export const logo = (page: Page, bytes: Buffer, type: string) =>
    page.evaluate(
        async ([data, mime, { height, fill }]) => {
            const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
                type: mime,
            });
            const bmp = await createImageBitmap(blob);
            const canvas = Object.assign(document.createElement("canvas"), {
                width: bmp.width,
                height: bmp.height,
            });
            const context = canvas.getContext("2d")!;
            context.drawImage(bmp, 0, 0);
            const h = Math.round(Math.min(bmp.width, bmp.height) * height);
            const { data: px } = context.getImageData(
                bmp.width - h * 5,
                bmp.height - h * 2,
                h * 5,
                h * 2,
            );
            let hits = 0;
            for (let i = 0; i < px.length; i += 4)
                if ([0, 1, 2].every((c) => Math.abs(px[i + c]! - fill[c]!) < 24)) hits++;
            return { width: bmp.width, height: bmp.height, hits };
        },
        [bytes.toString("base64"), type, ASCII.logo] as const,
    );

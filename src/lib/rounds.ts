import { CATEGORIES, CONFIG, DEFAULT_LANGUAGE, MODES, ROUTES, type Mode } from "./config.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import CATALOGUE from "../../catalogue/catalogue.json" with { type: "json" };
import { costUsd, Fallback, validPick, type Asset, type Input, type Picker } from "./selection.ts";

export { haiku, request, type Asset, type Input } from "./selection.ts";

export type Invalid = { error: string; field: "text" | "reaction" | "form" };

export const ext = (mime: string) => (mime === "image/png" ? "png" : "jpg");

const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : null);

export function parseInput(body: unknown, language: Language = DEFAULT_LANGUAGE): Input | Invalid {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    if (!isMode(b.mode)) return { error: errors.invalid, field: "form" };
    const text = str(b.text);
    const reaction = str(b.reaction);
    if (text === null || reaction === null) return { error: errors.invalid, field: "form" };
    if (b.example_id !== undefined) {
        const ex = examples(language).find((e) => e.id === b.example_id && e.mode === b.mode);
        if (!ex || text || reaction) return { error: errors.invalid, field: "form" };
        return { mode: ex.mode, text: ex.text, reaction: ex.reaction ?? null, example_id: ex.id };
    }
    if (!text) return { error: flow.required, field: "text" };
    if (text.length > CONFIG.TEXT_MAX)
        return { error: `${flow.limit}: ${CONFIG.TEXT_MAX}`, field: "text" };
    if (reaction && b.mode !== "reply") return { error: errors.invalid, field: "form" };
    if (reaction.length > CONFIG.REACTION_MAX)
        return { error: `${flow.limit}: ${CONFIG.REACTION_MAX}`, field: "reaction" };
    return { mode: b.mode, text, reaction: reaction || null, example_id: null };
}

export function checkCatalogue(records: Asset[], hosts: readonly string[] = CONFIG.MEDIA_HOSTS) {
    const ids = new Set<string>();
    for (const r of records) {
        const url = URL.parse(r.image_url);
        if (
            !/^[a-z0-9-]+$/.test(r.asset_id) ||
            ids.has(r.asset_id) ||
            r.asset_id === "none" ||
            r.asset_id === "random" ||
            !["image/png", "image/jpeg"].includes(r.mime) ||
            !CATEGORIES.includes(r.category as never) ||
            ![r.keywords.length, r.meaning, r.alt, r.source_url].every(Boolean) ||
            url?.protocol !== "https:" ||
            !hosts.includes(url.host) ||
            !url.pathname.endsWith(`.${ext(r.mime)}`)
        )
            throw new Error(`invalid catalogue record: ${r.asset_id}`);
        ids.add(r.asset_id);
    }
    if (CATEGORIES.some((c) => !records.some((r) => r.category === c)))
        throw new Error("catalogue_too_small");
    return records;
}

export const catalogue = checkCatalogue(CATALOGUE);

const shuffle = <T>(xs: T[]): T[] => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j] as T, a[i] as T];
    }
    return a;
};

export type Option = {
    asset_id: string;
    url: string;
    alt: string;
    mime: string;
    source_url: string;
};

export async function createRound(
    db: D1Database,
    pick: Picker,
    input: Input,
    now = Date.now(),
    assets = catalogue,
) {
    let ai: string[] | null = null;
    let fallback: string | null = null;
    let usage = null as Anthropic.Usage | null;
    let latency_ms: number | null = null;
    const today = await db
        .prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM rounds WHERE created_at >= ?")
        .bind(now - (now % CONFIG.BUDGET_WINDOW_MS))
        .first<{ spent: number }>();
    if ((today?.spent ?? 0) >= CONFIG.DAILY_BUDGET_USD) fallback = "budget";
    else {
        const started = performance.now();
        try {
            const got = await pick(input, assets, (u) => (usage = u));
            if (got === "BLOCKED") fallback = "blocked";
            else if (validPick(got, assets)) ai = got;
            else fallback = "invalid";
        } catch (e) {
            fallback = e instanceof Fallback ? e.message : "error";
        }
        latency_ms = Math.round(performance.now() - started);
    }
    const cost_usd = usage
        ? costUsd(usage)
        : fallback === "timeout" || fallback === "network"
          ? CONFIG.UNMETERED_COST_USD
          : 0;
    console.log(
        JSON.stringify({ event: "round", mode: input.mode, fallback, latency_ms, cost_usd, usage }),
    );
    const ids =
        ai ??
        CATEGORIES.map(
            (c) => shuffle(assets.filter((a) => a.category === c))[0]?.asset_id as string,
        );
    const order = shuffle(ids);
    const byId = new Map(assets.map((a) => [a.asset_id, a]));
    const token = crypto.randomUUID();
    const expires_at = now + CONFIG.ROUND_TTL_MS;
    await db
        .prepare(
            "INSERT INTO rounds (token, mode, example_id, asset_ids, categories, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
            token,
            input.mode,
            input.example_id,
            JSON.stringify(ids),
            JSON.stringify(ids.map((id) => byId.get(id)?.category)),
            JSON.stringify(order),
            ai?.[0] ?? null,
            fallback,
            CONFIG.MODEL,
            CONFIG.PROMPT_VERSION,
            now,
            expires_at,
            cost_usd,
            latency_ms,
        )
        .run();
    const options: Option[] = order.map((id) => {
        const a = byId.get(id) as Asset;
        return {
            asset_id: id,
            url: `${ROUTES.media}${id}.${ext(a.mime)}`,
            alt: a.alt,
            mime: a.mime,
            source_url: a.source_url,
        };
    });
    return { token, options, expires_at };
}

type Row = {
    ai_pick: string | null;
    human_pick: string | null;
    atypical: string | null;
    expires_at: number;
};

export async function choose(
    db: D1Database,
    body: unknown,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    const { token, asset_id: pick, atypical = null } = b;
    if (
        typeof token !== "string" ||
        typeof pick !== "string" ||
        (atypical !== null && !CONFIG.ATYPICAL.includes(atypical as never))
    )
        return { status: 400, body: { error: errors.invalid } };
    const won = await db
        .prepare(
            "UPDATE rounds SET human_pick = ?1, atypical = ?2, answered_at = ?3 WHERE token = ?4 AND human_pick IS NULL AND expires_at > ?3 AND (?1 = 'none' OR EXISTS (SELECT 1 FROM json_each(rounds.asset_ids) WHERE value = ?1))",
        )
        .bind(pick, atypical, now, token)
        .run();
    const row = await db
        .prepare("SELECT ai_pick, human_pick, atypical, expires_at FROM rounds WHERE token = ?")
        .bind(token)
        .first<Row>();
    if (!row || row.expires_at <= now) return { status: 410, body: { error: flow.expired } };
    const ai_pick = row.ai_pick ?? "random";
    if (!won.meta.changes) {
        if (row.human_pick === null) return { status: 400, body: { error: errors.invalid } };
        if (row.human_pick !== pick)
            return {
                status: 409,
                body: {
                    error: errors.conflict,
                    human_pick: row.human_pick,
                    ai_pick,
                    match: ai_pick === row.human_pick,
                },
            };
        if (atypical && !row.atypical)
            await db
                .prepare("UPDATE rounds SET atypical = ? WHERE token = ? AND atypical IS NULL")
                .bind(atypical, token)
                .run();
    }
    return { status: 200, body: { human_pick: pick, ai_pick, match: ai_pick === pick } };
}

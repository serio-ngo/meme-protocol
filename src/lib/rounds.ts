import {
    ACTIVITY_MASK_MAX,
    CONFIG,
    DEFAULT_LANGUAGE,
    EMOTIONS,
    MEDIA_FILTERS,
    MODES,
    type Emotion,
    type Feeling,
    type MediaFilter,
    type Mode,
    SERVER,
} from "./config.ts";
import { stats } from "./stats.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import GIFS from "../../catalogue/gifs.json" with { type: "json" };
import IMAGES from "../../catalogue/images.json" with { type: "json" };
import {
    costUsd,
    Fallback,
    validPick,
    type Asset,
    type Captioner,
    type Input,
    type Picker,
} from "./selection.ts";

export { captioner, haiku, request, type Asset, type Input } from "./selection.ts";

export type Invalid = { error: string; field: "text" | "form" };

const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
const isEmotion = (v: unknown): v is Emotion =>
    typeof v === "object" &&
    v !== null &&
    Object.keys(v).length === EMOTIONS.length &&
    EMOTIONS.every((e) => {
        const n = (v as Record<string, unknown>)[e];
        return Number.isInteger(n) && (n as number) >= 0 && (n as number) <= CONFIG.EMOTION_MAX;
    });
const isMedia = (v: unknown): v is MediaFilter => MEDIA_FILTERS.includes(v as MediaFilter);
const isExclude = (v: unknown): v is string[] =>
    Array.isArray(v) &&
    v.length <= CONFIG.REROLL_HISTORY_MAX &&
    v.every((id) => typeof id === "string");
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : null);

export function parseInput(body: unknown, language: Language = DEFAULT_LANGUAGE): Input | Invalid {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    if (!isMode(b.mode)) return { error: errors.invalid, field: "form" };
    const media = b.media ?? MEDIA_FILTERS[0];
    if (!isMedia(media)) return { error: errors.invalid, field: "form" };
    const text = str(b.text);
    const emotion = b.emotion ?? null;
    const exclude = b.exclude ?? [];
    if (text === null || (emotion !== null && !isEmotion(emotion)) || !isExclude(exclude))
        return { error: errors.invalid, field: "form" };
    if (b.example_id !== undefined) {
        const ex = examples(language).find((e) => e.id === b.example_id && e.mode === b.mode);
        if (!ex || text) return { error: errors.invalid, field: "form" };
        return { mode: ex.mode, text: ex.text, example_id: ex.id, emotion, media, exclude };
    }
    if (!text && !emotion) return { error: flow.required, field: "text" };
    if (text.length > CONFIG.TEXT_MAX)
        return { error: `${flow.limit}: ${CONFIG.TEXT_MAX}`, field: "text" };
    return { mode: b.mode, text, example_id: null, emotion, media, exclude };
}

const mediaUrl = (u: string) => {
    const url = URL.parse(u);
    return (
        url?.href === u &&
        !url.username &&
        (SERVER.MEDIA_ORIGINS as readonly string[]).includes(url.origin)
    );
};

export const byMedia = (assets: Asset[], media: MediaFilter) =>
    assets.filter((a) => (a.mime === SERVER.GIF_MIME) === (media === "gif"));

export function checkCatalogue(records: Asset[]) {
    const seen = new Set<string>();
    for (const r of records) {
        if (
            !/^[a-z0-9-]+$/.test(r.asset_id) ||
            seen.has(r.asset_id) ||
            seen.has(r.url) ||
            r.asset_id === "none" ||
            r.asset_id === "random" ||
            !mediaUrl(r.url) ||
            !(SERVER.MEDIA_TYPES as readonly string[]).includes(r.mime) ||
            !EMOTIONS.includes(r.emotion as Feeling) ||
            ![r.keywords.length, r.meaning, r.alt].every(Boolean)
        )
            throw new Error(`invalid catalogue record: ${r.asset_id}`);
        seen.add(r.asset_id).add(r.url);
    }
    if (
        MEDIA_FILTERS.some((m) =>
            EMOTIONS.some((e) => !byMedia(records, m).some((r) => r.emotion === e)),
        )
    )
        throw new Error("catalogue_too_small");
    return records;
}

export const catalogue = checkCatalogue([...IMAGES, ...GIFS] as Asset[]);
const emotionOf = new Map(catalogue.map((a) => [a.asset_id, a.emotion]));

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
};

type Round = {
    id: string;
    mode: Mode;
    example_id: string | null;
    asset_ids: string[];
    display_order: string[];
    ai_pick: string | null;
    fallback: string | null;
    model: string;
    prompt_version: string;
    created_at: number;
    expires_at: number;
    cost_usd: number;
    latency_ms: number | null;
    emotion?: Emotion | null;
    is_reroll?: boolean;
    media_kind?: MediaFilter;
    human_pick?: string;
};

const b64 = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
const unb64 = (text: string) =>
    Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const key = async (secret: string) =>
    crypto.subtle.importKey(
        "raw",
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)),
        "AES-GCM",
        false,
        ["encrypt", "decrypt"],
    );

async function seal(round: Round, secret: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await key(secret),
        new TextEncoder().encode(JSON.stringify(round)),
    );
    return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

async function unseal(token: unknown, secret: string): Promise<Round | null> {
    if (typeof token !== "string") return null;
    const [iv = "", data = ""] = token.split(".");
    try {
        const plain = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: unb64(iv) },
            await key(secret),
            unb64(data),
        );
        return JSON.parse(new TextDecoder().decode(plain));
    } catch {
        return null;
    }
}

function meter() {
    const m = {
        usage: null as Anthropic.Usage | null,
        cost: 0,
        add: (u: Anthropic.Usage) => {
            m.usage = u;
            m.cost += costUsd(u);
        },
    };
    return m;
}

const spent = ({ usage, cost }: ReturnType<typeof meter>, fallback: string | null) =>
    usage ? cost : fallback === "timeout" || fallback === "network" ? SERVER.UNMETERED_COST_USD : 0;

export async function createRound(
    pick: Picker,
    input: Input,
    secret: string,
    now = Date.now(),
    assets = catalogue,
) {
    const excluded = new Set(input.exclude);
    const available = assets.filter((a) => !excluded.has(a.asset_id));
    if (EMOTIONS.some((e) => !available.some((a) => a.emotion === e)))
        throw new Error("reroll_exhausted");
    let ids: string[] = [];
    let aiPick: string | null = null;
    let fallback: string | null = null;
    const used = meter();
    const started = performance.now();
    try {
        const got = await pick(input, assets, used.add);
        if (got === "BLOCKED") fallback = "blocked";
        else if (validPick(got, assets)) {
            ids = got.filter((id) => !excluded.has(id));
            aiPick = ids.includes(got[0]!) ? got[0]! : null;
            if (ids.length !== got.length) fallback = "reroll";
        } else fallback = "invalid";
    } catch (e) {
        fallback = e instanceof Fallback ? e.message : "error";
    }
    const latency_ms = Math.round(performance.now() - started);
    const cost_usd = spent(used, fallback);
    console.log(
        JSON.stringify({
            event: "round",
            mode: input.mode,
            fallback,
            latency_ms,
            cost_usd,
            usage: used.usage,
        }),
    );
    const byId = new Map(assets.map((a) => [a.asset_id, a]));
    for (const e of EMOTIONS) {
        if (ids.some((id) => byId.get(id)?.emotion === e)) continue;
        const pool = available.filter((a) => a.emotion === e);
        ids.push(pool[Math.floor(Math.random() * pool.length)]!.asset_id);
    }
    const order = shuffle(ids);
    const expires_at = now + SERVER.ROUND_TTL_MS;
    const token = await seal(
        {
            id: crypto.randomUUID(),
            mode: input.mode,
            example_id: input.example_id,
            asset_ids: ids,
            display_order: order,
            ai_pick: aiPick,
            fallback,
            model: SERVER.MODEL,
            prompt_version: SERVER.PROMPT_VERSION,
            created_at: now,
            expires_at,
            cost_usd,
            latency_ms,
            emotion: input.emotion,
            is_reroll: input.exclude.length > 0,
            media_kind: input.media,
        },
        secret,
    );
    const option = (id: string): Option => {
        const a = byId.get(id) as Asset;
        return { asset_id: id, alt: a.alt, url: a.url, mime: a.mime };
    };
    return { token, options: order.map(option), expires_at, top: option(ids[0]!), random: !aiPick };
}

const shown = (round: Round, pick: unknown): pick is string =>
    pick === "none" || round.asset_ids.includes(pick as string);
const answer = (value: unknown) =>
    value == null ? null : CONFIG.ATYPICAL.find((a) => a === value);

export async function choose(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    const round = await unseal(b.token, secret);
    if (!round || round.expires_at <= now) return { status: 410, body: { error: flow.expired } };
    const atypical = answer(b.atypical);
    if (!shown(round, b.asset_id) || atypical === undefined)
        return { status: 400, body: { error: errors.invalid } };
    const saved =
        (await writeRound(db, round, b.asset_id, now, atypical)) ??
        (await db
            .prepare("SELECT human_pick FROM rounds WHERE token = ?")
            .bind(round.id)
            .first<{ human_pick: string }>());
    if (!saved) throw new Error("round_not_saved");
    const { human_pick } = saved;
    const ai_pick = round.ai_pick ?? "random";
    return {
        status: 200,
        body: {
            ai_pick,
            human_pick,
            match: ai_pick === human_pick,
            receipt: await seal({ ...round, human_pick }, secret),
            stats: await stats(db),
        },
    };
}

export async function save(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const b = (body ?? {}) as Record<string, unknown>;
    const round = await unseal(b.receipt, secret);
    const atypical = answer(b.atypical);
    if (!round || !shown(round, round.human_pick) || atypical === undefined)
        return { status: 400, body: { error: COPY[language].errors.invalid } };
    if (round.expires_at <= now)
        return { status: 410, body: { error: COPY[language].flow.expired } };
    await writeRound(db, round, round.human_pick, now, atypical);
    return { status: 200, body: { stats: await stats(db) } };
}

const isMasks = (v: unknown): v is number[] =>
    Array.isArray(v) &&
    v.length === CONFIG.OPTIONS &&
    v.every((n) => Number.isInteger(n) && n >= 0 && n <= ACTIVITY_MASK_MAX);

export async function activity(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const b = (body ?? {}) as Record<string, unknown>;
    const round = await unseal(b.receipt, secret);
    if (!round?.human_pick || !isMasks(b.masks))
        return { status: 400, body: { error: COPY[language].errors.invalid } };
    if (round.created_at + SERVER.ACTIVITY_TTL_MS <= now)
        return { status: 410, body: { error: COPY[language].flow.expired } };
    const m = b.masks;
    const cards = m.map((_, i) => `card_${i}_flags`);
    await db
        .prepare(
            `UPDATE rounds SET ${cards.map((c) => `${c} = ${c} | ?`).join(", ")} WHERE token = ? AND (${cards.map((c) => `${c} | ? <> ${c}`).join(" OR ")})`,
        )
        .bind(...m, round.id, ...m)
        .run();
    return { status: 200, body: {} };
}

async function writeRound(
    db: D1Database,
    round: Round,
    pick: string,
    now: number,
    atypical: string | null,
) {
    const comparedPick = round.fallback === null ? round.ai_pick : null;
    return db
        .prepare(
            "INSERT INTO rounds (token, mode, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms, human_pick, atypical, answered_at, joy, sadness, surprise, calm, ai_emotion, human_emotion, is_reroll, media_kind, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0) ON CONFLICT (token) DO UPDATE SET atypical = excluded.atypical WHERE rounds.atypical IS NULL AND excluded.atypical IS NOT NULL RETURNING human_pick",
        )
        .bind(
            round.id,
            round.mode,
            round.example_id,
            JSON.stringify(round.asset_ids),
            JSON.stringify(round.display_order),
            comparedPick,
            round.fallback,
            round.model,
            round.prompt_version,
            round.created_at,
            round.expires_at,
            round.cost_usd,
            round.latency_ms,
            pick,
            atypical,
            now,
            ...EMOTIONS.map((e) => round.emotion?.[e] ?? null),
            emotionOf.get(comparedPick ?? "") ?? null,
            emotionOf.get(pick) ?? null,
            round.is_reroll === undefined ? null : Number(round.is_reroll),
            round.media_kind ?? null,
        )
        .first<{ human_pick: string }>();
}

export async function caption(
    write: Captioner,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
    assets = catalogue,
): Promise<{ status: number; body: object }> {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    const round = await unseal(b.receipt, secret);
    if (!round || round.expires_at <= now) return { status: 410, body: { error: flow.expired } };
    const asset = assets.find((a) => a.asset_id === b.asset_id);
    if (!round.human_pick || !asset || !round.asset_ids.includes(asset.asset_id))
        return { status: 400, body: { error: errors.invalid } };
    const input = parseInput({ mode: round.mode, text: b.text, emotion: b.emotion }, language);
    if ("error" in input) return { status: 400, body: input };
    let text: string | null = null;
    let fallback: string | null = null;
    const used = meter();
    const started = performance.now();
    try {
        const got = await write({ ...input, language, asset }, used.add);
        if (got === "BLOCKED") fallback = "blocked";
        else text = got;
    } catch (e) {
        fallback = e instanceof Fallback ? e.message : "error";
    }
    console.log(
        JSON.stringify({
            event: "caption",
            mode: input.mode,
            model: SERVER.CAPTION.model,
            prompt_version: SERVER.CAPTION.promptVersion,
            fallback,
            latency_ms: Math.round(performance.now() - started),
            cost_usd: spent(used, fallback),
            usage: used.usage,
        }),
    );
    return text
        ? { status: 200, body: { caption: text } }
        : { status: 503, body: { error: flow.captionFailed } };
}

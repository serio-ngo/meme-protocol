import {
    CONFIG,
    DEFAULT_LANGUAGE,
    EMOTIONS,
    MODES,
    type Emotion,
    type Mode,
    SERVER,
} from "./config.ts";
import { stats } from "./stats.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import CATALOGUE from "../../catalogue/catalogue.json" with { type: "json" };
import { costUsd, Fallback, validPick, type Asset, type Input, type Picker } from "./selection.ts";

export { haiku, request, type Asset, type Input } from "./selection.ts";

export type Invalid = { error: string; field: "text" | "reaction" | "form" };

export const ext = (mime: string) => (mime === "image/png" ? "png" : "jpg");

const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
const isEmotion = (v: unknown): v is Emotion =>
    typeof v === "object" &&
    v !== null &&
    Object.keys(v).length === EMOTIONS.length &&
    EMOTIONS.every((e) => {
        const n = (v as Record<string, unknown>)[e];
        return Number.isInteger(n) && (n as number) >= 0 && (n as number) <= CONFIG.EMOTION_MAX;
    });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : null);

export function parseInput(body: unknown, language: Language = DEFAULT_LANGUAGE): Input | Invalid {
    const { errors, flow } = COPY[language];
    const b = (body ?? {}) as Record<string, unknown>;
    if (!isMode(b.mode)) return { error: errors.invalid, field: "form" };
    const text = str(b.text);
    const reaction = str(b.reaction);
    const emotion = b.emotion ?? null;
    if (text === null || reaction === null || (emotion !== null && !isEmotion(emotion)))
        return { error: errors.invalid, field: "form" };
    if (b.example_id !== undefined) {
        const ex = examples(language).find((e) => e.id === b.example_id && e.mode === b.mode);
        if (!ex || text || reaction || emotion) return { error: errors.invalid, field: "form" };
        return {
            mode: ex.mode,
            text: ex.text,
            reaction: ex.reaction ?? null,
            example_id: ex.id,
            emotion: null,
        };
    }
    if (!text && !(emotion && EMOTIONS.some((e) => emotion[e])))
        return { error: flow.required, field: "text" };
    if (text.length > CONFIG.TEXT_MAX)
        return { error: `${flow.limit}: ${CONFIG.TEXT_MAX}`, field: "text" };
    if (reaction && b.mode !== "reply") return { error: errors.invalid, field: "form" };
    if (reaction.length > CONFIG.REACTION_MAX)
        return { error: `${flow.limit}: ${CONFIG.REACTION_MAX}`, field: "reaction" };
    return { mode: b.mode, text, reaction: reaction || null, example_id: null, emotion };
}

export function imgflip(a: Pick<Asset, "imgflip" | "mime">) {
    const { image, slugImage, page } = SERVER.IMGFLIP;
    const numeric = /^\d+$/.test(a.imgflip);
    const name = numeric ? Number(a.imgflip).toString(36) : a.imgflip;
    return {
        url: `${numeric ? image : slugImage}${name}.${ext(a.mime)}`,
        source_url: `${page}${a.imgflip}`,
    };
}

export function checkCatalogue(records: Asset[]) {
    const ids = new Set<string>();
    for (const r of records) {
        if (
            !/^[a-z0-9-]+$/.test(r.asset_id) ||
            ids.has(r.asset_id) ||
            r.asset_id === "none" ||
            r.asset_id === "random" ||
            !/^[A-Za-z0-9-]+$/.test(r.imgflip) ||
            !["image/png", "image/jpeg"].includes(r.mime) ||
            !isEmotion(r.emotion) ||
            ![r.keywords.length, r.meaning, r.alt].every(Boolean)
        )
            throw new Error(`invalid catalogue record: ${r.asset_id}`);
        ids.add(r.asset_id);
    }
    if (records.length < CONFIG.OPTIONS) throw new Error("catalogue_too_small");
    return records;
}

export const catalogue = checkCatalogue(CATALOGUE);

const distance = (a: Emotion, b: Emotion) => Math.hypot(...EMOTIONS.map((e) => a[e] - b[e]));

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

export async function createRound(
    pick: Picker,
    input: Input,
    secret: string,
    now = Date.now(),
    assets = catalogue,
) {
    let ai: string[] | null = null;
    let fallback: string | null = null;
    let usage = null as Anthropic.Usage | null;
    const started = performance.now();
    try {
        const got = await pick(input, assets, (u) => (usage = u));
        if (got === "BLOCKED") fallback = "blocked";
        else if (validPick(got, assets)) ai = got;
        else fallback = "invalid";
    } catch (e) {
        fallback = e instanceof Fallback ? e.message : "error";
    }
    const latency_ms = Math.round(performance.now() - started);
    const cost_usd = usage
        ? costUsd(usage)
        : fallback === "timeout" || fallback === "network"
          ? SERVER.UNMETERED_COST_USD
          : 0;
    console.log(
        JSON.stringify({ event: "round", mode: input.mode, fallback, latency_ms, cost_usd, usage }),
    );
    const pool = input.emotion
        ? assets
              .map((a) => ({ a, d: distance(a.emotion, input.emotion as Emotion) }))
              .sort((x, y) => x.d - y.d)
              .slice(0, SERVER.EMOTION_POOL)
              .map(({ a }) => a)
        : assets;
    const ids =
        ai ??
        shuffle(pool)
            .slice(0, CONFIG.OPTIONS)
            .map((a) => a.asset_id);
    const order = shuffle(ids);
    const expires_at = now + SERVER.ROUND_TTL_MS;
    const byId = new Map(assets.map((a) => [a.asset_id, a]));
    const token = await seal(
        {
            id: crypto.randomUUID(),
            mode: input.mode,
            example_id: input.example_id,
            asset_ids: ids,
            display_order: order,
            ai_pick: ai?.[0] ?? null,
            fallback,
            model: SERVER.MODEL,
            prompt_version: SERVER.PROMPT_VERSION,
            created_at: now,
            expires_at,
            cost_usd,
            latency_ms,
        },
        secret,
    );
    const options: Option[] = order.map((id) => {
        const a = byId.get(id) as Asset;
        return { asset_id: id, alt: a.alt, mime: a.mime, ...imgflip(a) };
    });
    return { token, options, expires_at };
}

const shown = (round: Round, pick: unknown): pick is string =>
    pick === "none" || round.asset_ids.includes(pick as string);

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
    if (!shown(round, b.asset_id)) return { status: 400, body: { error: errors.invalid } };
    const ai_pick = round.ai_pick ?? "random";
    return {
        status: 200,
        body: {
            ai_pick,
            match: ai_pick === b.asset_id,
            receipt: await seal({ ...round, human_pick: b.asset_id }, secret),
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
    const { atypical = null } = b;
    const round = await unseal(b.receipt, secret);
    const pick = round?.human_pick;
    if (
        !round ||
        !shown(round, pick) ||
        (atypical !== null && !CONFIG.ATYPICAL.includes(atypical as never))
    )
        return { status: 400, body: { error: COPY[language].errors.invalid } };
    await db
        .prepare(
            "INSERT OR IGNORE INTO rounds (token, mode, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms, human_pick, atypical, answered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
            round.id,
            round.mode,
            round.example_id,
            JSON.stringify(round.asset_ids),
            JSON.stringify(round.display_order),
            round.ai_pick,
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
        )
        .run();
    return { status: 200, body: {} };
}

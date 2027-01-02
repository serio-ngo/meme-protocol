import { Buffer } from "node:buffer";
import * as v from "valibot";
import {
    CONFIG,
    DEFAULT_LANGUAGE,
    EMOTIONS,
    type Emotion,
    type MediaFilter,
    MEDIA_FILTERS,
    PICKS,
    PRESET_CAPTIONS,
    PRESETS,
    SERVER,
    SETS,
    type SetType,
} from "./config.ts";
import { ActivityBody, AnswerBody, Catalogue, EvalBody, ChoiceBody, RoundBody } from "./schema.ts";
import { dateOf, stats } from "./stats.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import GIFS from "../../catalogue/gifs.json" with { type: "json" };
import IMAGES from "../../catalogue/images.json" with { type: "json" };
import MONO from "../../catalogue/mono.json" with { type: "json" };
import {
    allowed,
    costUsd,
    Fallback,
    gradeRequest,
    hosts,
    pool,
    request,
    signRequest,
    validPick,
    type Asset,
    type Captioned,
    type Input,
    type Picker,
} from "./selection.ts";

export { picker, request, type Asset, type Input } from "./selection.ts";

export type Invalid = { error: string; field: "text" | "form" };

export function parseInput(body: unknown, language: Language = DEFAULT_LANGUAGE): Input | Invalid {
    const { errors, flow } = COPY[language];
    const parsed = v.safeParse(RoundBody, body ?? {});
    if (!parsed.success) return { error: errors.invalid, field: "form" };
    const b = parsed.output;
    const text = (b.text ?? "").trim();
    const emotion = b.emotion ?? null;
    const media = b.media ?? SERVER.DEFAULT_MEDIA;
    const exclude = b.exclude ?? [];
    const from = b.from ?? 0;
    const sets = b.single === true ? SETS.slice(0, 1) : SETS.slice(from);
    if (
        new Set(exclude).size !== exclude.length ||
        exclude.some((id) => !emotionOf.has(id)) ||
        exclude.length !== CONFIG.OPTIONS * from
    )
        return { error: errors.invalid, field: "form" };
    if (b.example_id !== undefined) {
        const ex = examples(language).find((e) => e.id === b.example_id);
        if (!ex || text) return { error: errors.invalid, field: "form" };
        return {
            text: ex.text,
            example_id: ex.id,
            emotion,
            media,
            exclude,
            sets,
            language,
        };
    }
    if (!text && !emotion) return { error: flow.required, field: "text" };
    if (text.length > CONFIG.TEXT_MAX)
        return { error: `${flow.limit}: ${CONFIG.TEXT_MAX}`, field: "text" };
    return { text, example_id: null, emotion, media, exclude, sets, language };
}

const mono = new Set(MONO.map((a) => a.asset_id));
export const kindOf = (a: Asset): MediaFilter =>
    mono.has(a.asset_id) ? "ascii" : a.mime === SERVER.GIF_MIME ? "gif" : "image";
export const byMedia = (assets: Asset[], media: MediaFilter) =>
    assets.filter((a) => kindOf(a) === media);

export function checkCatalogue(records: Asset[]) {
    const parsed = v.safeParse(Catalogue, records);
    if (!parsed.success) throw new Error(`invalid catalogue record: ${v.summarize(parsed.issues)}`);
    for (const m of MEDIA_FILTERS)
        for (const set of SETS) {
            const own = new Set(pool(set, byMedia(records, m)).map((a) => a.asset_id));
            const preset = PRESETS[m][set];
            if (
                preset.length !== PICKS[m] ||
                new Set(preset).size !== preset.length ||
                preset.some((id) => !own.has(id))
            )
                throw new Error(`invalid_preset: ${m} ${set}`);
        }
    return records;
}

export const catalogue = checkCatalogue([...IMAGES, ...GIFS, ...MONO] as Asset[]);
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
    caption: string;
    ascii?: boolean;
    join?: Option;
};

export type Round = {
    id: string;
    example_id: string | null;
    asset_ids: string[];
    display_order: string[];
    ai_pick: string | null;
    fallback: string | null;
    error?: string | null;
    model: string;
    prompt_version: string;
    created_at: number;
    expires_at: number;
    cost_usd: number;
    latency_ms: number | null;
    emotion?: Emotion | null;
    media_kind?: MediaFilter | "times" | "life";
    set_type?: SetType | "daily" | "user";
    human_pick?: string;
    from?: number;
    to?: number;
    year_off?: number | null;
    sharpened?: number | null;
};

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const unb64 = (text: string) => Buffer.from(text, "base64url");
const key = async (secret: string) =>
    crypto.subtle.importKey(
        "raw",
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)),
        "AES-GCM",
        false,
        ["encrypt", "decrypt"],
    );

export function failed(event: string, e: unknown, more: object = {}): undefined {
    const reason = e instanceof Error ? e.message : "error";
    console.log(JSON.stringify({ event, ...more, reason }));
}

export async function seal(value: object, secret: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await key(secret),
        new TextEncoder().encode(JSON.stringify(value)),
    );
    return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

export async function unseal<T = Round>(token: unknown, secret: string): Promise<T | null> {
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

export function createRounds(
    pick: Picker,
    input: Input,
    secret: string,
    now = Date.now(),
    assets = catalogue,
    stop = new AbortController().signal,
) {
    const available = allowed(input, assets);
    const count = PICKS[input.media];
    if (input.sets.some((set) => pool(set, available).length < count))
        throw new Error("catalogue_exhausted");
    const ask = async (set: SetType) => {
        const started = performance.now();
        const seen = { usage: null as Anthropic.Usage | null, cost_usd: 0 };
        let got: Captioned | null = null;
        let error: string | null = null;
        try {
            const meter = (usage: Anthropic.Usage | null) => {
                seen.usage = usage;
                seen.cost_usd = usage ? costUsd(usage) : SERVER.UNMETERED_COST_USD;
            };
            const out = await pick(input, set, assets, meter, stop);
            if (out === "BLOCKED") error = "blocked";
            else if (validPick(out.ids, assets, count)) got = out;
            else error = "invalid";
        } catch (e) {
            error = e instanceof Fallback ? e.message : "error";
        }
        return { got, error, latency_ms: Math.round(performance.now() - started), ...seen };
    };
    const answers = input.sets.map((set) => ({ set, answer: ask(set) }));
    return (async function* () {
        const byId = new Map(assets.map((a) => [a.asset_id, a]));
        const ascii = input.media === "ascii";
        let blocked = false;
        for (const { set, answer } of answers) {
            const { got, latency_ms, cost_usd, usage, ...own } = await answer;
            blocked ||= own.error === "blocked";
            const error = blocked ? "blocked" : own.error;
            const fallback = error && "preset";
            const { ids, captions } =
                got && !error
                    ? got
                    : {
                          ids: [...PRESETS[input.media][set]],
                          captions:
                              PRESET_CAPTIONS[input.media][input.language ?? DEFAULT_LANGUAGE][set],
                      };
            const meme = (i: number): Option => {
                const { asset_id, alt, url, mime } = byId.get(ids[i]!) as Asset;
                const caption = captions[i]!.toLocaleUpperCase(input.language);
                return { asset_id, alt, url, mime, caption, ascii };
            };
            const doubles = hosts(input, set);
            const slots = Array.from({ length: CONFIG.OPTIONS }, (_, i) => i);
            const order = [
                ...shuffle(slots.filter((i) => !doubles.includes(i))),
                ...shuffle([...doubles]),
            ];
            const tile = (i: number) => {
                const at = doubles.indexOf(i);
                return at < 0 ? meme(i) : { ...meme(i), join: meme(CONFIG.OPTIONS + at) };
            };
            console.log(
                JSON.stringify({
                    event: "round",
                    set,
                    fallback,
                    error,
                    latency_ms,
                    cost_usd,
                    usage,
                }),
            );
            const expires_at = now + SERVER.ROUND_TTL_MS;
            yield {
                set: SETS.indexOf(set),
                token: await seal(
                    {
                        id: crypto.randomUUID(),
                        example_id: input.example_id,
                        asset_ids: ids,
                        display_order: order.map((i) => ids[i]!),
                        ai_pick: ids[0]!,
                        fallback,
                        error,
                        model: SERVER.MODEL,
                        prompt_version: SERVER.PROMPT_VERSION,
                        created_at: now,
                        expires_at,
                        cost_usd,
                        latency_ms,
                        emotion: input.emotion,
                        media_kind: input.media,
                        set_type: set,
                    },
                    secret,
                ),
                options: order.map(tile),
                expires_at,
                top: meme(0),
                random: fallback !== null,
            };
        }
    })();
}

const shown = (round: Round, pick: unknown): pick is string =>
    round.display_order.includes(pick as string);
export const receipt = (body: unknown) => (body ?? {}) as { token?: unknown; receipt?: unknown };

export async function choose(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const { errors, flow } = COPY[language];
    const round = await unseal(receipt(body).token, secret);
    if (!round || round.expires_at <= now) return { status: 410, body: { error: flow.expired } };
    const b = v.safeParse(ChoiceBody, body);
    if (
        !b.success ||
        !shown(round, b.output.asset_id) ||
        (round.from !== undefined && b.output.from === undefined)
    )
        return { status: 400, body: { error: errors.invalid } };
    const year_off = round.from === undefined ? null : Math.abs(b.output.from! - round.from);
    const saved =
        (await writeRound(
            db,
            {
                ...round,
                year_off,
                sharpened: round.from === undefined ? null : (b.output.sharpened ?? null),
            },
            b.output.asset_id,
            now,
            b.output.atypical ?? null,
        )) ??
        (await db
            .prepare("SELECT human_pick, year_off, sharpened FROM rounds WHERE token = ?")
            .bind(round.id)
            .first<Saved>());
    if (!saved) throw new Error("round_not_saved");
    const { human_pick } = saved;
    const ai_pick = round.ai_pick ?? "random";
    return {
        status: 200,
        body: {
            ai_pick,
            human_pick,
            match: ai_pick === human_pick,
            receipt: await seal({ ...round, ...saved }, secret),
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
    const round = await unseal(receipt(body).receipt, secret);
    const b = v.safeParse(AnswerBody, body);
    if (!round || !shown(round, round.human_pick) || !b.success)
        return { status: 400, body: { error: COPY[language].errors.invalid } };
    if (round.expires_at <= now)
        return { status: 410, body: { error: COPY[language].flow.expired } };
    await writeRound(db, round, round.human_pick, now, b.output.atypical ?? null);
    return { status: 200, body: { stats: await stats(db) } };
}

export async function activity(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const parsed = v.safeParse(ActivityBody, body);
    const round = await unseal(receipt(body).receipt, secret);
    if (!parsed.success || !round?.human_pick)
        return { status: 400, body: { error: COPY[language].errors.invalid } };
    if (round.created_at + SERVER.ACTIVITY_TTL_MS <= now)
        return { status: 410, body: { error: COPY[language].flow.expired } };
    const m = parsed.output.masks;
    const cards = m.map((_, i) => `card_${i}_flags`);
    await db
        .prepare(
            `UPDATE rounds SET ${cards.map((c) => `${c} = ${c} | ?`).join(", ")} WHERE token = ? AND (${cards.map((c) => `${c} | ? <> ${c}`).join(" OR ")})`,
        )
        .bind(...m, round.id, ...m)
        .run();
    return { status: 200, body: {} };
}

type Saved = Required<Pick<Round, "human_pick" | "year_off" | "sharpened">>;

export async function writeRound(
    db: D1Database,
    round: Round,
    pick: string,
    now: number,
    atypical: string | null,
    before: D1PreparedStatement[] = [],
) {
    const flags = round.media_kind === "times" || round.media_kind === "life" ? null : 0;
    const row = db
        .prepare(
            "INSERT INTO rounds (token, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms, human_pick, atypical, answered_at, joy, sadness, surprise, calm, ai_emotion, human_emotion, media_kind, set_type, error, card_0_flags, card_1_flags, card_2_flags, card_3_flags, year_off, sharpened) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (token) DO UPDATE SET atypical = excluded.atypical WHERE rounds.atypical IS NULL AND excluded.atypical IS NOT NULL RETURNING human_pick, year_off, sharpened",
        )
        .bind(
            round.id,
            round.example_id,
            JSON.stringify(round.asset_ids),
            JSON.stringify(round.display_order),
            round.ai_pick,
            round.fallback,
            round.model,
            round.prompt_version,
            dateOf(round.created_at),
            dateOf(round.expires_at),
            round.cost_usd,
            round.latency_ms,
            pick,
            atypical,
            dateOf(now),
            ...EMOTIONS.map((e) => round.emotion?.[e] ?? null),
            emotionOf.get(round.ai_pick ?? "") ?? null,
            emotionOf.get(pick) ?? null,
            round.media_kind ?? null,
            round.set_type ?? null,
            round.error ?? null,
            flags,
            flags,
            flags,
            flags,
            round.year_off ?? null,
            round.sharpened ?? null,
        );
    const results = await db.batch<Saved>([...before, row]);
    return results.at(-1)!.results[0] ?? null;
}

export function evalRequest(
    body: unknown,
    language: Language,
    assets = catalogue,
): Anthropic.MessageCreateParamsNonStreaming | null {
    const parsed = v.safeParse(EvalBody, body);
    if (!parsed.success) return null;
    const b = parsed.output;
    if (b.kind === "grade") return gradeRequest(b.rubric, b.output);
    if (b.kind !== "pick") return signRequest(b);
    const input = parseInput(body, language);
    return "error" in input ? null : request(input, b.set, byMedia(assets, input.media));
}

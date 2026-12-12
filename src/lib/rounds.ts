import * as v from "valibot";
import {
    ASCII_MIX,
    ASCII_ROUND,
    CONFIG,
    DEFAULT_LANGUAGE,
    EMOTIONS,
    type Emotion,
    type MediaFilter,
    type Mode,
    PRESETS,
    SERVER,
    SETS,
    type SetType,
} from "./config.ts";
import {
    ActivityBody,
    AnswerBody,
    CaptionBody,
    Catalogue,
    ChoiceBody,
    RoundBody,
} from "./schema.ts";
import { stats } from "./stats.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import GIFS from "../../catalogue/gifs.json" with { type: "json" };
import IMAGES from "../../catalogue/images.json" with { type: "json" };
import {
    allowed,
    costUsd,
    Fallback,
    pool,
    validPick,
    validPlans,
    type Asset,
    type Captioner,
    type Input,
    type Mixer,
    type Picker,
    type Plan,
} from "./selection.ts";
import { compose, type Tiles } from "./mix.ts";

export { captioner, mixer, picker, request, type Asset, type Input } from "./selection.ts";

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
    const sets =
        b.single === true
            ? SETS.slice(0, 1)
            : media === "ascii"
              ? SETS.slice(0, ASCII_ROUND.sets)
              : SETS.slice(from);
    if (
        new Set(exclude).size !== exclude.length ||
        exclude.some((id) => !emotionOf.has(id)) ||
        exclude.length !== CONFIG.OPTIONS * from
    )
        return { error: errors.invalid, field: "form" };
    if (b.example_id !== undefined) {
        const ex = examples(language).find((e) => e.id === b.example_id && e.mode === b.mode);
        if (!ex || text) return { error: errors.invalid, field: "form" };
        return {
            mode: ex.mode,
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
    return { mode: b.mode, text, example_id: null, emotion, media, exclude, sets, language };
}

export const kindOf = (a: Asset): MediaFilter => (a.mime === SERVER.GIF_MIME ? "gif" : "image");
export const byMedia = (assets: Asset[], media: MediaFilter) =>
    assets.filter((a) => kindOf(a) === media);

export function checkCatalogue(records: Asset[]) {
    const parsed = v.safeParse(Catalogue, records);
    if (!parsed.success) throw new Error(`invalid catalogue record: ${v.summarize(parsed.issues)}`);
    for (const m of ["image", "gif"] as const)
        for (const set of SETS) {
            const own = new Set(pool(set, byMedia(records, m)).map((a) => a.asset_id));
            const preset = PRESETS[m][set];
            if (
                preset.length !== CONFIG.OPTIONS ||
                new Set(preset).size !== preset.length ||
                preset.some((id) => !own.has(id))
            )
                throw new Error(`invalid_preset: ${m} ${set}`);
        }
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
    caption?: string;
    version?: (typeof ASCII_MIX.modes)[Plan["mode"]];
};

type Round = {
    id: string;
    mode: Mode;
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
    media_kind?: MediaFilter;
    set_type?: SetType;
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
        calls: 0,
        add: (u: Anthropic.Usage | null) => {
            m.calls++;
            m.usage = u ?? m.usage;
            m.cost += u ? costUsd(u) : SERVER.UNMETERED_COST_USD;
        },
    };
    return m;
}

export function createRounds(
    pick: Picker,
    input: Input,
    secret: string,
    now = Date.now(),
    assets = catalogue,
) {
    const available = allowed(input, assets);
    if (input.sets.some((set) => pool(set, available).length < CONFIG.OPTIONS))
        throw new Error("catalogue_exhausted");
    return (async function* () {
        const byId = new Map(assets.map((a) => [a.asset_id, a]));
        const option = (id: string): Option => {
            const a = byId.get(id) as Asset;
            return { asset_id: id, alt: a.alt, url: a.url, mime: a.mime };
        };
        const taken = new Set<string>();
        let usage = null as Anthropic.Usage | null;
        let cost = 0;
        const answers = pick(input, assets, (u) => {
            usage = u ?? usage;
            cost = u ? costUsd(u) : SERVER.UNMETERED_COST_USD;
        });
        let failure: string | null = null;
        const started = performance.now();
        try {
            for (const set of input.sets) {
                const left = available.filter((a) => !taken.has(a.asset_id));
                let ids: string[] = [];
                let error: string | null = failure;
                if (!failure)
                    try {
                        const got = (await answers.next()).value;
                        if (got === "BLOCKED") error = "blocked";
                        else if (validPick(got, left)) ids = got;
                        else error = "invalid";
                    } catch (e) {
                        failure = error = e instanceof Fallback ? e.message : "error";
                    }
                const fallback = error && "preset";
                if (error) ids = [...PRESETS[input.media as keyof typeof PRESETS][set]];
                ids.forEach((id) => taken.add(id));
                const order = shuffle(ids);
                const latency_ms = Math.round(performance.now() - started);
                const cost_usd = cost / input.sets.length;
                console.log(
                    JSON.stringify({
                        event: "round",
                        mode: input.mode,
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
                            mode: input.mode,
                            example_id: input.example_id,
                            asset_ids: ids,
                            display_order: order,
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
                    options: order.map(option),
                    expires_at,
                    top: option(ids[0]!),
                    random: fallback !== null,
                };
            }
            await answers.next();
            console.log(JSON.stringify({ event: "round_call", cost_usd: cost, usage }));
        } finally {
            await answers.return();
        }
    })();
}

export function createMix(
    mix: Mixer,
    input: Input,
    secret: string,
    tiles: Tiles,
    now = Date.now(),
) {
    return (async function* () {
        const started = performance.now();
        let usage = null as Anthropic.Usage | null;
        let cost = 0;
        let error: string | null = null;
        let plans: Plan[] = [];
        try {
            const got = await mix(input, (u) => {
                usage = u ?? usage;
                cost = u ? costUsd(u) : SERVER.UNMETERED_COST_USD;
            });
            if (got === "BLOCKED") error = "blocked";
            else if (validPlans(got)) plans = got;
            else error = "invalid";
        } catch (e) {
            error = e instanceof Fallback ? e.message : "error";
        }
        const fallback = error && "preset";
        const words = ASCII_MIX.presetCaptions[input.language ?? DEFAULT_LANGUAGE];
        if (error)
            plans = ASCII_MIX.presets.map((p, i) => ({
                ...p,
                memes: [...p.memes],
                caption: words[i]!,
            }));
        const loaded = await tiles([...new Set(plans.flatMap((p) => p.memes))]);
        const options: Option[] = await Promise.all(
            plans.map(async (p, i) => ({
                asset_id: `mix-${i + 1}-${p.layout}-${p.memes.join("-")}`,
                alt: p.memes
                    .map((m) => ASCII_MIX.memes[m as keyof typeof ASCII_MIX.memes])
                    .join(" | "),
                url: await compose(p, loaded),
                mime: "image/png",
                caption: p.caption,
                version: ASCII_MIX.modes[p.mode],
            })),
        );
        const ids = options.map((o) => o.asset_id);
        const order = shuffle(options);
        const latency_ms = Math.round(performance.now() - started);
        console.log(
            JSON.stringify({
                event: "round",
                mode: input.mode,
                media: input.media,
                fallback,
                error,
                latency_ms,
                cost_usd: cost,
                usage,
            }),
        );
        const expires_at = now + SERVER.ROUND_TTL_MS;
        yield {
            set: 0,
            token: await seal(
                {
                    id: crypto.randomUUID(),
                    mode: input.mode,
                    example_id: input.example_id,
                    asset_ids: ids,
                    display_order: order.map((o) => o.asset_id),
                    ai_pick: ids[0]!,
                    fallback,
                    error,
                    model: SERVER.MODEL,
                    prompt_version: ASCII_MIX.promptVersion,
                    created_at: now,
                    expires_at,
                    cost_usd: cost,
                    latency_ms,
                    emotion: input.emotion,
                    media_kind: input.media,
                    set_type: SETS[0],
                },
                secret,
            ),
            options: order,
            expires_at,
            top: options[0]!,
            random: fallback !== null,
        };
    })();
}

const shown = (round: Round, pick: unknown): pick is string =>
    round.asset_ids.includes(pick as string);
const receipt = (body: unknown) => (body ?? {}) as { token?: unknown; receipt?: unknown };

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
    if (!b.success || !shown(round, b.output.asset_id))
        return { status: 400, body: { error: errors.invalid } };
    const saved =
        (await writeRound(db, round, b.output.asset_id, now, b.output.atypical ?? null)) ??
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

async function writeRound(
    db: D1Database,
    round: Round,
    pick: string,
    now: number,
    atypical: string | null,
) {
    return db
        .prepare(
            "INSERT INTO rounds (token, mode, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms, human_pick, atypical, answered_at, joy, sadness, surprise, calm, ai_emotion, human_emotion, media_kind, set_type, error, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0) ON CONFLICT (token) DO UPDATE SET atypical = excluded.atypical WHERE rounds.atypical IS NULL AND excluded.atypical IS NOT NULL RETURNING human_pick",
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
            ...EMOTIONS.map((e) => round.emotion?.[e] ?? null),
            emotionOf.get(round.ai_pick ?? "") ?? null,
            emotionOf.get(pick) ?? null,
            round.media_kind ?? null,
            round.set_type ?? null,
            round.error ?? null,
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
    const round = await unseal(receipt(body).receipt, secret);
    if (!round || round.expires_at <= now) return { status: 410, body: { error: flow.expired } };
    const b = v.safeParse(CaptionBody, body);
    const asset = b.success && assets.find((a) => a.asset_id === b.output.asset_id);
    if (!round.human_pick || !asset || !round.asset_ids.includes(asset.asset_id))
        return { status: 400, body: { error: errors.invalid } };
    const input = parseInput(
        { mode: round.mode, text: b.output.text, emotion: b.output.emotion },
        language,
    );
    if ("error" in input) return { status: 400, body: input };
    let text: string | null = null;
    let fallback: string | null = null;
    const used = meter();
    const started = performance.now();
    try {
        const got = await write({ ...input, language, asset, set_type: round.set_type }, used.add);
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
            cost_usd: used.cost,
            metered_calls: used.calls,
            usage: used.usage,
        }),
    );
    return text
        ? { status: 200, body: { caption: text } }
        : { status: 503, body: { error: flow.retry } };
}

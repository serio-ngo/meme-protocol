import * as v from "valibot";
import {
    ASCII_MEMES,
    CONFIG,
    DEFAULT_LANGUAGE,
    EMOTIONS,
    type Emotion,
    type MediaFilter,
    MEDIA_FILTERS,
    PICK_CAPTIONS,
    PICKS,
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
    EvalBody,
    ChoiceBody,
    RoundBody,
} from "./schema.ts";
import { stats } from "./stats.ts";
import { COPY, examples, type Language } from "./translations.ts";

import type Anthropic from "@anthropic-ai/sdk";
import GIFS from "../../catalogue/gifs.json" with { type: "json" };
import IMAGES from "../../catalogue/images.json" with { type: "json" };
import MONO from "../../catalogue/mono.json" with { type: "json" };
import {
    allowed,
    captionRequest,
    costUsd,
    Fallback,
    gradeRequest,
    pool,
    request,
    validCaptions,
    validPick,
    type Asset,
    type Captioner,
    type Input,
    type Picker,
} from "./selection.ts";

export { captioner, picker, request, type Asset, type Input } from "./selection.ts";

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
        exclude.length !== PICKS[media] * from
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
    caption?: string;
    join?: Option;
};

type Round = {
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
    const count = PICKS[input.media];
    if (input.sets.some((set) => pool(set, available).length < count))
        throw new Error("catalogue_exhausted");
    return (async function* () {
        const byId = new Map(assets.map((a) => [a.asset_id, a]));
        const option = (id: string, caption?: string): Option => {
            const a = byId.get(id) as Asset;
            return { asset_id: id, alt: a.alt, url: a.url, mime: a.mime, caption };
        };
        const captioned = PICK_CAPTIONS[input.media];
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
                let captions: string[] = [];
                let error: string | null = failure;
                if (!failure)
                    try {
                        const got = (await answers.next()).value;
                        const both = typeof got === "object" && !Array.isArray(got) ? got : null;
                        const picked = Array.isArray(got) ? got : both?.ids;
                        if (got === "BLOCKED") error = "blocked";
                        else if (
                            validPick(picked, left, count) &&
                            (!captioned || validCaptions(both?.captions, count))
                        )
                            [ids, captions] = [picked, both?.captions ?? []];
                        else error = "invalid";
                    } catch (e) {
                        failure = error = e instanceof Fallback ? e.message : "error";
                    }
                const fallback = error && "preset";
                if (error) ids = [...PRESETS[input.media][set]];
                if (error && captioned)
                    captions = [
                        ...ASCII_MEMES.presetCaptions[input.language ?? DEFAULT_LANGUAGE][set],
                    ];
                const own = (id: string) =>
                    option(id, captioned ? (captions[ids.indexOf(id)] ?? "") : undefined);
                ids.forEach((id) => taken.add(id));
                const order = shuffle(ids.slice(0, CONFIG.OPTIONS));
                const hosts = shuffle(order).slice(0, count - CONFIG.OPTIONS);
                const tile = (id: string) => {
                    const at = hosts.indexOf(id);
                    const join = at < 0 ? undefined : ids[CONFIG.OPTIONS + at];
                    return join ? { ...own(id), join: own(join) } : own(id);
                };
                const latency_ms = Math.round(performance.now() - started);
                const cost_usd = cost / input.sets.length;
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
                    options: order.map(tile),
                    expires_at,
                    top: own(ids[0]!),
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

const shown = (round: Round, pick: unknown): pick is string =>
    round.display_order.includes(pick as string);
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
            "INSERT INTO rounds (token, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, cost_usd, latency_ms, human_pick, atypical, answered_at, joy, sadness, surprise, calm, ai_emotion, human_emotion, media_kind, set_type, error, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0) ON CONFLICT (token) DO UPDATE SET atypical = excluded.atypical WHERE rounds.atypical IS NULL AND excluded.atypical IS NOT NULL RETURNING human_pick",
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
    const input = parseInput({ text: b.output.text, emotion: b.output.emotion }, language);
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

export function evalRequest(
    body: unknown,
    language: Language,
    assets = catalogue,
): Anthropic.MessageCreateParamsNonStreaming | null {
    const parsed = v.safeParse(EvalBody, body);
    if (!parsed.success) return null;
    const b = parsed.output;
    if (b.kind === "grade") return gradeRequest(b.rubric, b.output);
    const input = parseInput(body, language);
    if ("error" in input) return null;
    const asset = assets.find((a) => a.asset_id === b.asset_id);
    const params =
        b.kind === "pick"
            ? request(input, byMedia(assets, input.media))
            : asset && captionRequest({ ...input, language, asset, set_type: b.set_type });
    return params
        ? { ...params, output_config: { ...params.output_config, effort: b.effort } }
        : null;
}

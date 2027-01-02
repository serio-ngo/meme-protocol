import type Anthropic from "@anthropic-ai/sdk";
import * as v from "valibot";
import { printable } from "../ascii/index.ts";
import { Answer, pickIds, type SignTask } from "./schema.ts";
import {
    CONFIG,
    DEFAULT_LANGUAGE,
    DOUBLES,
    EMOTIONS,
    LANGUAGE_NAMES,
    PICKS,
    type Emotion,
    type Feeling,
    type MediaFilter,
    SERVER,
    SETS,
    type SetType,
    SIGN,
} from "./config.ts";
import {
    CATALOGUE_HEAD,
    catalogueLine,
    gradeMessage,
    GRADER,
    partHead,
    DRAW_SYSTEM,
    drawMessage,
    GUESS_SYSTEM,
    guessMessage,
    judgeMessage,
    SYSTEM,
    userMessage,
} from "./prompt.ts";

export type Asset = {
    asset_id: string;
    url: string;
    keywords: string[];
    meaning: string;
    alt: string;
    emotion: Feeling;
    mime: string;
};

export type Input = {
    text: string;
    example_id: string | null;
    emotion: Emotion | null;
    media: MediaFilter;
    exclude: string[];
    sets: SetType[];
    language?: keyof typeof LANGUAGE_NAMES;
};

export type Captioned = { ids: string[]; captions: string[] };

export type Picker = (
    input: Input,
    set: SetType,
    assets: Asset[],
    meter: (usage: Anthropic.Usage | null) => void,
    stop: AbortSignal,
) => Promise<Captioned | "BLOCKED">;

export function costUsd(usage: Anthropic.Usage) {
    const price = SERVER.USD_PER_MTOK;
    return (
        (usage.input_tokens * price.input +
            (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite +
            (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
            usage.output_tokens * price.output) /
        1_000_000
    );
}

export const validPick = (ids: unknown, assets: Asset[], count: number): ids is string[] =>
    v.is(pickIds(new Set(assets.map((a) => a.asset_id)), count), ids);

export const SLOTS = ["pick", "second", "third", "fourth", "fifth", "sixth"] as const;
const SET_CODE: Record<SetType, string> = { balanced: "b", literal: "l", abstract: "a" };

const fnv = (text: string) => {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
};
export const pool = (set: SetType, assets: Asset[]) =>
    assets.filter((a) => SETS[fnv(a.asset_id) % SETS.length] === set);
const code = (set: SetType, i: number) => `${SET_CODE[set]}${i + 1}`;
export const codePattern = (sets: readonly SetType[], assets: Asset[]) =>
    `^(${sets
        .map((set) => {
            const n = pool(set, assets).length;
            const tens = Array.from(
                { length: Math.floor(n / 10) },
                (_, t) => `|${t + 1}[0-${Math.min(9, n - (t + 1) * 10)}]`,
            );
            return `${SET_CODE[set]}([1-${Math.min(9, n)}]${tens.join("")})`;
        })
        .join("|")})$`;

const plain = (caption: string) => {
    const text = caption.trim().replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replaceAll("…", "...");
    return validCaption(text) ? text : "";
};

export const setPicks = (
    answer: v.InferOutput<typeof Answer>["memes"],
    set: SetType,
    assets: Asset[],
    count: number,
): Captioned => {
    const ids = new Map(
        SETS.flatMap((s) => pool(s, assets).map((a, i) => [code(s, i), a.asset_id] as const)),
    );
    const own = new Set(pool(set, assets).map((a) => a.asset_id));
    const picked = SLOTS.slice(0, count).map((slot) => answer[slot]);
    return {
        ids: picked.map((p, i) => {
            const id = ids.get(p?.meme ?? "") ?? "";
            return i >= CONFIG.OPTIONS || own.has(id) ? id : "";
        }),
        captions: picked.map((p) => plain(p?.caption ?? "")),
    };
};

export const hosts = (
    { text, emotion, media }: Pick<Input, "text" | "emotion" | "media">,
    set: SetType,
): readonly number[] => {
    if (PICKS[media] === CONFIG.OPTIONS) return [];
    const seed = JSON.stringify([text, EMOTIONS.map((e) => emotion?.[e]), set]);
    return DOUBLES[fnv(seed) % DOUBLES.length] ?? [];
};

export const allowed = (input: Input, assets: Asset[]) =>
    assets.filter((a) => !input.exclude.includes(a.asset_id));

const object = (properties: Record<string, object>) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
});
const string = { type: "string" };

const faults = { type: "array", items: object({ meme: string, reason: string }) };
export const gradeRequest = (rubric: string, answer: string) =>
    ({
        model: SERVER.GRADE.model,
        max_tokens: SERVER.GRADE.maxTokens,
        system: GRADER,
        messages: [
            {
                role: "user",
                content: gradeMessage(rubric, answer),
            },
        ],
        output_config: {
            format: { type: "json_schema", schema: object({ choice: faults, caption: faults }) },
        },
    }) satisfies Anthropic.MessageCreateParamsNonStreaming;

const year = {
    type: "integer",
    enum: Array.from({ length: SIGN.years[1] - SIGN.years[0] + 1 }, (_, i) => SIGN.years[0] + i),
};
const list = (items: object) => ({ type: "array", items });
function signTask(task: SignTask) {
    if (task.kind === "draw")
        return {
            system: DRAW_SYSTEM,
            content: drawMessage(task.name, task.from, task.to, task.hint),
            schema: object({ svg: string }),
        };
    if (task.kind === "guess")
        return {
            system: GUESS_SYSTEM,
            content: guessMessage(task.picture, task.names, task.width),
            schema: object({ name: { type: "integer", enum: [0, 1, 2, 3] }, from: year }),
        };
    const n = { type: "integer" };
    return {
        content: [
            {
                type: "image" as const,
                source: {
                    type: "base64" as const,
                    media_type: "image/png" as const,
                    data: task.image,
                },
            },
            { type: "text" as const, text: judgeMessage(task.questions) },
        ],
        schema: object({
            pictures: list(
                task.questions
                    ? object({ n, pick: { type: "string", enum: ["a", "b", "c", "d"] } })
                    : object({ n, see: string, names: list(string) }),
            ),
        }),
    };
}
export function signRequest(task: SignTask) {
    const { system, content, schema } = signTask(task);
    return {
        model: task.kind === "judge" ? task.model : SERVER.SIGN.model,
        max_tokens: SERVER.MAX_TOKENS,
        ...(system && { system }),
        messages: [{ role: "user", content }],
        output_config: { effort: SERVER.SIGN.effort, format: { type: "json_schema", schema } },
    } satisfies Anthropic.MessageCreateParamsNonStreaming;
}

export const validCaption = (caption: string) =>
    caption.trim() === caption &&
    caption.length <= CONFIG.CAPTION_MAX &&
    caption.split("\n").length <= 2 &&
    printable(caption) &&
    !/[{}]/.test(caption);

export function request(
    input: Input,
    set: SetType,
    assets: Asset[],
): Anthropic.MessageCreateParamsNonStreaming {
    const doubles = hosts(input, set).map(
        (host, i) => `${SLOTS[host]} + ${SLOTS[CONFIG.OPTIONS + i]}`,
    );
    const parts = doubles.length ? SETS : [set];
    const catalogue = [
        CATALOGUE_HEAD,
        ...parts.flatMap((part) => [
            partHead(part),
            ...pool(part, assets).map((a, i) => catalogueLine(code(part, i), a)),
        ]),
    ].join("\n");
    const user = userMessage(
        input,
        set,
        doubles,
        LANGUAGE_NAMES[input.language ?? DEFAULT_LANGUAGE],
    );
    const meme = (from: readonly SetType[]) =>
        object({ meme: { type: "string", pattern: codePattern(from, assets) }, caption: string });
    const memes = SLOTS.slice(0, PICKS[input.media]).map((slot, i) => [
        slot,
        meme(i < CONFIG.OPTIONS ? [set] : SETS),
    ]);
    return {
        model: SERVER.MODEL,
        max_tokens: SERVER.MAX_TOKENS,
        system: [
            { type: "text", text: SYSTEM },
            { type: "text", text: catalogue, cache_control: { type: "ephemeral", ttl: "1h" } },
        ],
        messages: [{ role: "user", content: user }],
        output_config: {
            effort: SERVER.PICK_EFFORT,
            format: {
                type: "json_schema",
                schema: object({
                    status: { type: "string", enum: ["OK", "BLOCKED"] },
                    memes: object(Object.fromEntries(memes)),
                }),
            },
        },
    };
}

export class Fallback extends Error {}

export type Client = {
    messages: {
        create: (p: Anthropic.MessageCreateParams, o: { signal: AbortSignal }) => Promise<unknown>;
    };
};

const answerJson = v.pipe(v.string(), v.parseJson(), Answer);

export const picker =
    (client: Client | null, timeoutMs: number = SERVER.TIMEOUT_MS): Picker =>
    async (input, set, assets, meter, stop) => {
        if (!client) throw new Fallback("no_key");
        const signal = AbortSignal.any([stop, AbortSignal.timeout(timeoutMs)]);
        const res = (await client.messages
            .create(request(input, set, assets), { signal })
            .catch((e: { status?: number }) => {
                if (signal.aborted || !e.status) meter(null);
                if (signal.aborted) throw new Fallback("timeout");
                throw new Fallback(e.status ? `http_${e.status}` : "network", { cause: e });
            })) as Anthropic.Message;
        meter(res.usage);
        if (res.stop_reason === "refusal") return "BLOCKED";
        if (res.stop_reason === "max_tokens") throw new Fallback("max_tokens");
        const out = v.safeParse(answerJson, res.content.find((c) => c.type === "text")?.text);
        if (!out.success) throw new Fallback("invalid");
        if (out.output.status === "BLOCKED") return "BLOCKED";
        return setPicks(out.output.memes, set, assets, PICKS[input.media]);
    };

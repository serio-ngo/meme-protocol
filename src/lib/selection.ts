import type Anthropic from "@anthropic-ai/sdk";
import * as v from "valibot";
import { printable } from "../ascii/index.ts";
import { PickedSet, pickIds } from "./schema.ts";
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
} from "./config.ts";
import { GRADER, SET_STYLE, SYSTEM } from "./prompt.ts";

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
    assets: Asset[],
    meter?: (usage: Anthropic.Usage | null) => void,
) => AsyncGenerator<Captioned | "BLOCKED", void>;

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

export const validPick = (
    ids: unknown,
    assets: Asset[],
    count: number = CONFIG.OPTIONS,
): ids is string[] => v.is(pickIds(new Set(assets.map((a) => a.asset_id)), count), ids);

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

export const setPicks = (
    answer: v.InferOutput<typeof PickedSet> | undefined,
    set: SetType,
    assets: Asset[],
    count: number,
): Captioned => {
    const ids = new Map(
        SETS.flatMap((s) => pool(s, assets).map((a, i) => [code(s, i), a.asset_id] as const)),
    );
    const own = new Set(pool(set, assets).map((a) => a.asset_id));
    const picked = SLOTS.slice(0, count).map((slot) => answer?.[slot]);
    return {
        ids: picked.map((p, i) => {
            const id = ids.get(p?.meme ?? "") ?? "";
            return i >= CONFIG.OPTIONS || own.has(id) ? id : "";
        }),
        captions: picked.map((p) => p?.caption ?? ""),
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

const esc = (s: string) => s.replaceAll("<", "‹").replaceAll(">", "›");

const emotionLine = (emotion: Emotion | null) =>
    emotion
        ? `Emotion, 0 to ${CONFIG.EMOTION_MAX}: ${EMOTIONS.map((e) => `${e} ${emotion[e]}`).join(", ")}`
        : "";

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
                content: `<rubric>${esc(rubric)}</rubric>\n<answer>${esc(answer)}</answer>`,
            },
        ],
        output_config: {
            format: { type: "json_schema", schema: object({ choice: faults, caption: faults }) },
        },
    }) satisfies Anthropic.MessageCreateParamsNonStreaming;

export const validCaption = (caption: string) =>
    caption.trim() === caption &&
    caption.length <= CONFIG.CAPTION_MAX &&
    caption.split("\n").length <= 2 &&
    printable(caption) &&
    !/[{}]/.test(caption);

export function request(input: Input, assets: Asset[]): Anthropic.MessageCreateParamsNonStreaming {
    const slots = SLOTS.slice(0, PICKS[input.media]);
    const catalogue = [
        "Catalogue. Each line: code (emotion): meaning | shows: what the image shows | keywords. Each set has its own part of the catalogue and chooses its four memes only from that part; the right panel of a double comes from any part.",
        ...SETS.flatMap((set) => {
            const own = pool(set, assets);
            return [
                `## ${set} set (${own.length})`,
                ...own.map(
                    (a, i) =>
                        `${code(set, i)} (${a.emotion}): ${a.meaning} | shows: ${a.alt} | ${a.keywords.join(", ")}`,
                ),
            ];
        }),
    ].join("\n");
    const user = [
        input.text ? `<message>${esc(input.text)}</message>` : "",
        emotionLine(input.emotion),
        "Sets, one per line, each with its own pick:",
        ...input.sets.map((set) => {
            const doubles = hosts(input, set).map(
                (host, i) => `${SLOTS[host]} + ${SLOTS[CONFIG.OPTIONS + i]}`,
            );
            return `${set}: ${SET_STYLE[set]}.${doubles.length ? ` Doubles: ${doubles.join(", ")}.` : ""}`;
        }),
        `Language: ${LANGUAGE_NAMES[input.language ?? DEFAULT_LANGUAGE]}`,
    ]
        .filter(Boolean)
        .join("\n");
    const meme = (from: string) => object({ meme: { $ref: `#/$defs/${from}` }, caption: string });
    const codes = (sets: readonly SetType[]) => ({
        type: "string",
        pattern: codePattern(sets, assets),
    });
    return {
        model: SERVER.MODEL,
        max_tokens: SERVER.MAX_TOKENS,
        thinking: { type: "disabled" },
        system: [
            { type: "text", text: SYSTEM },
            { type: "text", text: catalogue, cache_control: { type: "ephemeral", ttl: "1h" } },
        ],
        messages: [{ role: "user", content: user }],
        output_config: {
            effort: SERVER.PICK_EFFORT,
            format: {
                type: "json_schema",
                schema: {
                    ...object({
                        status: { type: "string", enum: ["OK", "BLOCKED"] },
                        intent: string,
                        unsaid: string,
                        ...Object.fromEntries(
                            input.sets.map((set) => [
                                set,
                                object(
                                    Object.fromEntries(
                                        slots.map((slot, i) => [
                                            slot,
                                            i < CONFIG.OPTIONS ? meme(set) : meme("any"),
                                        ]),
                                    ),
                                ),
                            ]),
                        ),
                    }),
                    $defs: {
                        ...Object.fromEntries(input.sets.map((set) => [set, codes([set])])),
                        ...(slots.length > CONFIG.OPTIONS && { any: codes(SETS) }),
                    },
                },
            },
        },
    };
}

export class Fallback extends Error {}

type Client = {
    messages: {
        create: (p: Anthropic.MessageCreateParams, o: { signal: AbortSignal }) => Promise<unknown>;
    };
};

function fail(
    e: unknown,
    signal: AbortSignal,
    meter?: (usage: Anthropic.Usage | null) => void,
): never {
    const status = (e as { status?: number }).status;
    if (signal.aborted || !status) meter?.(null);
    if (signal.aborted) throw new Fallback("timeout");
    throw new Fallback(status ? `http_${status}` : "network", { cause: e });
}

const setJson = v.pipe(v.string(), v.parseJson(), PickedSet);

export const picker = (client: Client | null, timeoutMs: number = SERVER.TIMEOUT_MS): Picker =>
    async function* (input, assets, meter) {
        if (!client) throw new Fallback("no_key");
        const signal = AbortSignal.timeout(timeoutMs);
        let text = "";
        let usage = null as Anthropic.Usage | null;
        let stop: string | null = null;
        let done = 0;
        const ready = (): Captioned | "BLOCKED" | null => {
            const set = input.sets[done];
            if (!set) return null;
            if (/"status"\s*:\s*"BLOCKED"/.test(text)) return "BLOCKED";
            const json = text.match(
                new RegExp(`"${set}"\\s*:\\s*(\\{(?:[^{}]|\\{[^{}]*\\})*\\})`),
            )?.[1];
            if (!json) return null;
            const out = v.safeParse(setJson, json);
            const picked = out.success ? out.output : undefined;
            return setPicks(picked, set, assets, PICKS[input.media]);
        };
        try {
            const events = (await client.messages.create(
                { ...request(input, assets), stream: true },
                { signal },
            )) as AsyncIterable<Anthropic.RawMessageStreamEvent>;
            for await (const ev of events) {
                if (ev.type === "message_start") meter?.((usage = ev.message.usage));
                else if (ev.type === "message_delta") {
                    stop = ev.delta.stop_reason;
                    if (usage)
                        meter?.((usage = { ...usage, output_tokens: ev.usage.output_tokens }));
                } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
                    text += ev.delta.text;
                    for (let got = ready(); got; got = ready()) {
                        done++;
                        yield got;
                    }
                }
            }
        } catch (e) {
            fail(e, signal, meter);
        }
        for (; stop === "refusal" && done < input.sets.length; done++) yield "BLOCKED";
        if (stop === "max_tokens" && done < input.sets.length) throw new Fallback("max_tokens");
    };

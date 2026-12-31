import type Anthropic from "@anthropic-ai/sdk";
import * as v from "valibot";
import { DEFAULT_LANGUAGE, SERVER, SIGN } from "./config.ts";
import { seal, unseal } from "./rounds.ts";
import { LikeBody, MadeSign, PlayBody, SignAnswer, SignBody } from "./schema.ts";
import { names, score } from "./score.ts";
import { costUsd, signRequest, type Client } from "./selection.ts";
import { groups, type Group } from "./stats.ts";
import { COPY, type Language } from "./translations.ts";

export type Sign = {
    id: number;
    from: number;
    to: number;
    text: string[];
    svg: string;
    ai?: { pick: number; from: number };
    likes: number;
    token?: string;
};

type Row = {
    id: number;
    year_from: number;
    year_to: number;
    text: string;
    svg: string;
    ai_pick: number | null;
    ai_from: number;
    likes: number;
};
type Best = { user: string; score: number };

const DAILY =
    "SELECT * FROM signs WHERE type = 'daily' AND id = 1 + MAX(0, ?1) % (SELECT MAX(id) FROM signs WHERE type = 'daily')";
const BEST = "SELECT user, score FROM board WHERE day = ? ORDER BY score DESC, at LIMIT ?";

const dayOf = (now: number) => {
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: SERVER.SIGN.timeZone }).format(now);
    return (Date.parse(date) - Date.parse(SERVER.SIGN.firstDay)) / 86_400_000;
};

const invalid = (language: Language) => ({
    status: 400,
    body: { error: COPY[language].errors.invalid },
});

export async function today(db: D1Database, now = Date.now()) {
    const day = dayOf(now);
    const [, signs, best] = await db.batch([
        db.prepare("DELETE FROM board WHERE day < ?").bind(day),
        db.prepare(DAILY).bind(day),
        db.prepare(BEST).bind(day, SERVER.SIGN.top),
    ]);
    const row = signs!.results[0] as Row;
    const sign: Sign = {
        id: row.id,
        from: row.year_from,
        to: row.year_to,
        text: JSON.parse(row.text) as string[],
        svg: row.svg,
        ...(row.ai_pick !== null && { ai: { pick: row.ai_pick, from: row.ai_from } }),
        likes: row.likes,
    };
    return { day, sign, board: best!.results as Best[] };
}

export async function play(
    db: D1Database,
    body: unknown,
    _secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const parsed = v.safeParse(PlayBody, body);
    if (!parsed.success) return invalid(language);
    const { sign, pick, from, at, user, atypical } = parsed.output;
    const day = dayOf(now);
    const row = await db.prepare(DAILY).bind(day).first<Row>();
    if (row?.id !== sign) return { status: 410, body: { error: COPY[language].flow.expired } };
    const off = Math.abs(from - row.year_from);
    const [, , best] = await db.batch([
        db
            .prepare(
                "INSERT INTO board (day, score, at, user) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
            )
            .bind(day, score(pick, off), at, user),
        db
            .prepare(
                "INSERT INTO plays SELECT ?1, ?2, ?3 = 0, ?3 = 1, ?3 = 2, ?3 = 3, ?4 WHERE changes() > 0 ON CONFLICT DO UPDATE SET p0 = p0 + excluded.p0, p1 = p1 + excluded.p1, p2 = p2 + excluded.p2, p3 = p3 + excluded.p3, off = off + excluded.off",
            )
            .bind(sign, atypical ?? "", pick, off),
        db.prepare(BEST).bind(day, SERVER.SIGN.top),
    ]);
    return { status: 200, body: { board: best!.results } };
}

export async function like(
    db: D1Database,
    body: unknown,
    secret: string,
    _now?: number,
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const parsed = v.safeParse(LikeBody, body);
    if (!parsed.success) return invalid(language);
    const { sign, token, ai } = parsed.output;
    if (token === undefined) {
        const liked = await db
            .prepare(
                "UPDATE signs SET likes = likes + 1 WHERE type = 'daily' AND id = ? RETURNING likes",
            )
            .bind(sign)
            .first<{ likes: number }>();
        return liked ? { status: 200, body: liked } : invalid(language);
    }
    const made = v.safeParse(MadeSign, await unseal<unknown>(token, secret));
    if (!made.success) return invalid(language);
    const { id, from, to, text, svg } = made.output;
    await db
        .prepare(
            "INSERT INTO signs (type, id, year_from, year_to, text, svg, ai_pick, ai_from, likes) VALUES ('user', ?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO NOTHING",
        )
        .bind(id, from, to, JSON.stringify(text), svg, ai?.pick ?? null, ai?.from ?? null)
        .run();
    return { status: 200, body: { likes: 1 } };
}

export async function make(
    client: Client | null,
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const parsed = v.safeParse(SignBody, body);
    if (!parsed.success) return invalid(language);
    if (!client) throw new Error("no_key");
    const { picture, width, year, played } = parsed.output;
    const order = names(parsed.output.names);
    const shown = order.map(([, name]) => name);
    const daily = await db
        .prepare(
            "SELECT json_extract(text, '$[0]') AS name FROM signs WHERE type = 'daily' ORDER BY id",
        )
        .all<{ name: string }>();
    const taken = [...new Set([...shown, ...played, ...daily.results.map((r) => r.name)])];
    const started = performance.now();
    const res = (await client.messages.create(signRequest(picture, shown, width, year, taken), {
        signal: AbortSignal.timeout(SIGN.timeoutMs),
    })) as Anthropic.Message;
    console.log(
        JSON.stringify({
            event: "sign",
            stop: res.stop_reason,
            latency_ms: Math.round(performance.now() - started),
            cost_usd: costUsd(res.usage, SERVER.SIGN.usdPerMtok),
            usage: res.usage,
        }),
    );
    if (res.stop_reason !== "end_turn") throw new Error(String(res.stop_reason));
    const { guess, next } = v.parse(SignAnswer, res.content.find((c) => c.type === "text")?.text);
    if (taken.includes(next.name)) throw new Error("taken");
    const sign = v.parse(MadeSign, {
        id: now,
        from: next.from,
        to: next.to,
        text: [next.name, next.wrong1, next.wrong2, next.wrong3, next.note],
        svg: next.svg,
    });
    return {
        status: 200,
        body: {
            trial: [
                costUsd(res.usage, SERVER.SIGN.usdPerMtok),
                res.usage.input_tokens,
                res.usage.output_tokens,
            ],
            ai: {
                pick: order[guess.name]![0],
                from: Math.min(guess.from, SIGN.years[1] - width + 1),
            },
            next: { ...sign, likes: 0, token: await seal(sign, secret) },
        },
    };
}

export async function signStats(db: D1Database) {
    const { results } = await db
        .prepare(
            "SELECT atypical, SUM(p0 + p1 + p2 + p3) n, SUM(p0 + p1 + p2 + p3) eligible, SUM(p1 + p2 + p3) differ, SUM(off) off, SUM((p0 + p1 + p2 + p3) * ABS(ai_from - year_from)) ai FROM plays JOIN signs ON type = 'daily' AND id = sign GROUP BY atypical",
        )
        .all<Group & { off: number; ai: number }>();
    const sum = (key: "n" | "off" | "ai") => results.reduce((total, g) => total + g[key], 0);
    const n = sum("n");
    return n < SERVER.STATS_MIN_ROUNDS
        ? null
        : { groups: groups(results), off: sum("off") / n, aiOff: sum("ai") / n };
}

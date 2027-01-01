import type Anthropic from "@anthropic-ai/sdk";
import * as v from "valibot";
import { CONFIG, DEFAULT_LANGUAGE, SERVER, SIGN } from "./config.ts";
import { receipt, seal, unseal, type Round } from "./rounds.ts";
import { LikeBody, MadeSign, PlayBody, SignAnswer, SignBody } from "./schema.ts";
import { names, score } from "./score.ts";
import { costUsd, signRequest, type Client } from "./selection.ts";
import { dateOf, groups, type Group } from "./stats.ts";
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
    round?: string;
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

const dayOf = (now: number) => (dateOf(now) - Date.parse(SERVER.SIGN.firstDay)) / 86_400_000;

const sealGame = (
    own: Pick<Round, "example_id" | "ai_pick" | "cost_usd" | "latency_ms" | "set_type" | "from">,
    text: string[],
    secret: string,
    now: number,
) =>
    seal(
        {
            id: crypto.randomUUID(),
            asset_ids: Array.from({ length: CONFIG.OPTIONS }, (_, i) => String(i)),
            display_order: names(text).map(([i]) => String(i)),
            fallback: null,
            model: SERVER.SIGN.model,
            prompt_version: SERVER.SIGN.promptVersion,
            created_at: now,
            expires_at: now + SERVER.SIGN.tokenMs,
            media_kind: "times",
            ...own,
        },
        secret,
    );

const invalid = (language: Language) => ({
    status: 400,
    body: { error: COPY[language].errors.invalid },
});

export async function today(db: D1Database, secret: string, now = Date.now()) {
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
    sign.round = await sealGame(
        {
            example_id: String(row.id),
            ai_pick: row.ai_pick === null ? null : String(row.ai_pick),
            cost_usd: 0,
            latency_ms: null,
            set_type: "daily",
            from: row.year_from,
        },
        sign.text,
        secret,
        now,
    );
    return { day, sign, board: best!.results as Best[] };
}

export async function play(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
): Promise<{ status: number; body: object }> {
    const round = await unseal(receipt(body).receipt, secret);
    const day = dayOf(now);
    if (!round || dayOf(round.created_at) !== day)
        return { status: 410, body: { error: COPY[language].flow.expired } };
    const parsed = v.safeParse(PlayBody, body);
    if (!parsed.success || round.set_type !== "daily" || round.human_pick === undefined)
        return invalid(language);
    const [, best] = await db.batch([
        db
            .prepare(
                "INSERT INTO board (day, score, at, user) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM board WHERE day = ?1 AND score = ?2 AND at = ?3)",
            )
            .bind(
                day,
                score(Number(round.human_pick), round.year_off!),
                round.created_at,
                parsed.output.user,
            ),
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
    const latency_ms = Math.round(performance.now() - started);
    const cost_usd = costUsd(res.usage, SERVER.SIGN.usdPerMtok);
    console.log(
        JSON.stringify({
            event: "sign",
            stop: res.stop_reason,
            latency_ms,
            cost_usd,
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
    const pick = order[guess.name]![0];
    const round = await sealGame(
        {
            example_id: null,
            ai_pick: null,
            cost_usd,
            latency_ms,
            set_type: "user",
            from: sign.from,
        },
        sign.text,
        secret,
        now,
    );
    return {
        status: 200,
        body: {
            ai: { pick, from: Math.min(guess.from, SIGN.years[1] - width + 1) },
            next: { ...sign, likes: 0, token: await seal(sign, secret), round },
        },
    };
}

export async function signStats(db: D1Database, now = Date.now()) {
    const { results } = await db
        .prepare(
            "SELECT r.atypical, COUNT(*) n, COUNT(r.ai_pick) eligible, SUM(r.human_pick <> r.ai_pick) differ, SUM(r.human_pick = '0') hits, SUM(r.ai_pick = '0') aiHits, SUM(r.year_off) off, SUM(ABS(s.ai_from - s.year_from)) aiOff FROM rounds r JOIN signs s ON s.type = 'daily' AND s.id = r.example_id WHERE r.media_kind = 'times' AND r.created_at < ? GROUP BY r.atypical",
        )
        .bind(dateOf(now))
        .all<Group & Record<"hits" | "aiHits" | "off" | "aiOff", number>>();
    const sum = (key: "n" | "hits" | "aiHits" | "off" | "aiOff") =>
        results.reduce((total, g) => total + g[key], 0);
    const n = sum("n");
    return n < SERVER.STATS_MIN_ROUNDS
        ? null
        : {
              groups: groups(
                  results.map((g) =>
                      g.eligible < SERVER.STATS_MIN_ROUNDS ? { ...g, eligible: 0, differ: 0 } : g,
                  ),
              ),
              off: sum("off") / n,
              aiOff: sum("aiOff") / n,
              hits: (100 * sum("hits")) / n,
              aiHits: (100 * sum("aiHits")) / n,
          };
}

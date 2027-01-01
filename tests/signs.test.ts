import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { api } from "../src/lib/api.ts";
import { LIFE, PRESETS, ROUTES, SERVER, SIGN } from "../src/lib/config.ts";
import { restore } from "../src/lib/preferences.ts";
import { choose, createRounds, save, unseal } from "../src/lib/rounds.ts";
import { born, names, nextYear, score } from "../src/lib/score.ts";
import { life, lifeStats, like, make, play, signStats, today } from "../src/lib/signs.ts";
import { dateOf, stats } from "../src/lib/stats.ts";
import { COPY } from "../src/lib/translations.ts";
import { d1 } from "./d1.ts";

const SECRET = "test-secret";
const { errors, flow } = COPY.pl;
const DAY = 24 * 60 * 60_000;
const midnight = Date.parse(`${SERVER.SIGN.firstDay}T00:00:00+01:00`);
const NOW = midnight + DAY / 2;
const invalid = { status: 400, body: { error: errors.invalid } };

const game: { pick: number; from: number; at: number; atypical?: string } = {
    pick: 0,
    from: 1983,
    at: NOW,
};
const boardRows = "SELECT day, score, at, user FROM board ORDER BY at";
const gameRows =
    "SELECT token, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, answered_at, cost_usd, latency_ms, human_pick, atypical, media_kind, set_type, error, card_0_flags, card_1_flags, card_2_flags, card_3_flags, year_off FROM rounds ORDER BY set_type";
const userSigns = "SELECT * FROM signs WHERE type = 'user' ORDER BY id";
const likes = "SELECT COUNT(*) AS n, SUM(likes) AS likes FROM signs";
const dailyNames = (db: ReturnType<typeof d1>) =>
    db
        .rows("SELECT text FROM signs WHERE type = 'daily' ORDER BY id")
        .map((r) => (JSON.parse(r.text as string) as string[])[0]!);

const asked = {
    picture: "@#=\n.:@",
    names: ["Zorro", "Łódka", "Lampa", "Walkman"],
    width: 13,
    year: 1991,
    played: ["Walkman", "Yeti"],
};
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
const next = {
    name: "Trzepak",
    wrong1: "Huśtawka",
    wrong2: "Piaskownica",
    wrong3: "Karuzela",
    from: 1986,
    to: 1990,
    note: "Stał na każdym podwórku.",
    svg,
};
const reply = (own: Partial<typeof next> = {}, from = 1990) => ({
    guess: { name: 0, from },
    next: { ...next, ...own },
});

type Sent = {
    model: string;
    max_tokens: number;
    messages: { content: unknown }[];
    output_config: { effort: string; format: { type: string } };
};
const fake = (out: unknown = reply(), stop = "end_turn") => {
    const sent: Sent[] = [];
    const client = {
        messages: {
            create: async (p: unknown) => {
                sent.push(p as Sent);
                const text = typeof out === "string" ? out : JSON.stringify(out);
                return {
                    stop_reason: stop,
                    usage: { input_tokens: 5, output_tokens: 9 },
                    content: [{ type: "text", text }],
                };
            },
        },
    };
    return { client, sent };
};
type Made = {
    ai: { pick: number; from: number };
    next: { id: number; text: string[]; token: string; round: string };
};
const made = async (t: TestContext, now = NOW, secret = SECRET, db = d1(t)) => {
    const res = await make(fake().client, db, asked, secret, now);
    return res.body as Made;
};

type Reply = { human_pick: string; receipt: string; stats: object };
const answer = async (db: D1Database, body: object, now = NOW) => {
    const res = await choose(db, body, SECRET, now);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body as Reply;
};
const dailyRound = async (db: D1Database, now = NOW) => (await today(db, SECRET, now)).sign.round!;
const recorded = async (db: D1Database, own: Partial<typeof game> = {}) => {
    const { pick, from, at, atypical } = { ...game, ...own };
    const token = await dailyRound(db, at);
    return (await answer(db, { token, asset_id: String(pick), from, atypical }, at)).receipt;
};
const order = (text: string[]) => names(text).map(([i]) => String(i));

test("the sign of the day changes at midnight in Warsaw and starts again after the last one", async (t) => {
    const db = d1(t);
    const last = dailyNames(db).length;
    const seen = async (now: number) => {
        const { day, sign } = await today(db, SECRET, now);
        return [day, sign.id];
    };
    const days = [-1, 0, last - 1, last];
    assert.deepEqual(await Promise.all(days.map((n) => seen(NOW + n * DAY))), [
        [-1, 1],
        [0, 1],
        [last - 1, last],
        [last, 1],
    ]);
    assert.deepEqual(await seen(midnight + DAY - 1000), [0, 1]);
    assert.deepEqual(await seen(midnight + DAY), [1, 2]);
});

test("opening the game deletes the board of earlier days and returns the places of today", async (t) => {
    const db = d1(t);
    const eve = NOW - DAY;
    const old = await recorded(db, { at: eve });
    const fresh = await recorded(db);
    await play(db, { receipt: old, user: "Ala" }, SECRET, eve);
    await play(db, { receipt: fresh, user: "Ola" }, SECRET, NOW);
    const best = { user: "Ola", score: score(0, 0) };
    assert.deepEqual((await today(db, SECRET, NOW)).board, [best]);
    assert.deepEqual(db.rows(boardRows), [{ day: 0, at: NOW, ...best }]);
});

test("a saved username gets the score and the time of the recorded game, and a repeated request changes nothing", async (t) => {
    const db = d1(t);
    const receipt = await recorded(db, { atypical: "yes" });
    const save = (own: object) => play(db, { receipt, ...own }, SECRET, NOW + 60_000);
    const saved = { status: 200, body: { board: [{ user: "Ala", score: score(0, 0) }] } };
    assert.deepEqual(await save({ user: "  Ala ", score: 999, pick: 1 }), saved);
    const row = { day: 0, score: score(0, 0), at: NOW, user: "Ala" };
    assert.deepEqual(db.rows(boardRows), [row]);
    for (const user of ["Ala", "Ala 2"]) assert.deepEqual(await save({ user }), saved);
    assert.deepEqual(db.rows(boardRows), [row]);
    assert.equal(db.rows(gameRows).length, 1);
    const sealed = (await unseal(receipt, SECRET))!;
    assert.deepEqual(
        ["atypical", "user"].filter((key) => key in sealed),
        [],
    );
});

test("the best score comes first and the earlier of two equal ones before the later", async (t) => {
    const db = d1(t);
    let last;
    for (const [user, own] of [
        ["low", { pick: 1 }],
        ["late", { at: NOW + 2 }],
        ["early", { at: NOW + 1 }],
    ] as const)
        last = await play(db, { receipt: await recorded(db, own), user }, SECRET, NOW + 3);
    const board = [
        { user: "early", score: score(0, 0) },
        { user: "late", score: score(0, 0) },
        { user: "low", score: score(1, 0) },
    ];
    assert.deepEqual(last!.body, { board });
    assert.deepEqual((await today(db, SECRET, NOW)).board, board);
});

test("a username is saved only with the receipt of an answered daily game of today", async (t) => {
    const db = d1(t);
    const receipt = await recorded(db);
    const save = (body: object, now = NOW) => play(db, body, SECRET, now);
    const gone = { status: 410, body: { error: flow.expired } };
    const old = { sign: 1, pick: 0, from: 1983, at: NOW, user: "Ala" };
    assert.deepEqual(await save({ user: "Ala" }), gone);
    assert.deepEqual(await save({ receipt: "x.y", user: "Ala" }), gone);
    assert.deepEqual(await save(old), gone);
    assert.deepEqual(await save({ receipt, user: "Ala" }, NOW + DAY), gone);
    const ai = await made(t, NOW, SECRET, db);
    const drawn = await answer(db, { token: ai.next.round, asset_id: "0", from: 1990 });
    const round = await createRounds(
        async () => ({ ids: [...PRESETS.image.balanced], captions: ["a", "b", "c", "d"] }),
        {
            text: "x",
            example_id: null,
            emotion: null,
            media: "image",
            exclude: [],
            sets: ["balanced"],
        },
        SECRET,
        NOW,
    ).next();
    const { token, options } = round.value!;
    const meme = await answer(db, { token, asset_id: options[0]!.asset_id });
    for (const other of [meme.receipt, drawn.receipt, await dailyRound(db)])
        assert.deepEqual(await save({ receipt: other, user: "Ala" }), invalid);
    for (const user of ["", "a".repeat(SERVER.SIGN.user.max + 1), "<b>"])
        assert.deepEqual(await save({ receipt, user }), invalid, user);
    assert.deepEqual(db.rows(boardRows), []);
});

test("today's sign comes with a sealed round of its own for every page", async (t) => {
    const db = d1(t);
    const { sign } = await today(db, SECRET, NOW);
    const { id, ...round } = (await unseal(sign.round, SECRET))!;
    assert.deepEqual(round, {
        example_id: String(sign.id),
        asset_ids: ["0", "1", "2", "3"],
        display_order: order(sign.text),
        ai_pick: String(sign.ai!.pick),
        fallback: null,
        model: SERVER.SIGN.model,
        prompt_version: SERVER.SIGN.promptVersion,
        created_at: NOW,
        expires_at: NOW + 30 * DAY,
        cost_usd: 0,
        latency_ms: null,
        media_kind: "times",
        set_type: "daily",
        from: sign.from,
    });
    assert.notEqual((await unseal(await dailyRound(db), SECRET))!.id, id);
});

test("a game is one row without the hour, and a repeated answer keeps the first pick and year", async (t) => {
    const db = d1(t);
    const at = midnight + 1000;
    const date = Date.parse(SERVER.SIGN.firstDay);
    const { sign } = await today(db, SECRET, at);
    const first = { token: sign.round, asset_id: "1", from: sign.from + 3 };
    await answer(db, first, at);
    const again = { token: sign.round, asset_id: "0", from: sign.from };
    for (const body of [{ ...again, atypical: "yes" }, again]) {
        const reply = await answer(db, body, at + DAY);
        const sealed = (await unseal(reply.receipt, SECRET)) as unknown as Record<string, unknown>;
        assert.deepEqual([reply.human_pick, sealed.human_pick, sealed.year_off], ["1", "1", 3]);
    }
    const ai = await made(t, at, SECRET, db);
    await answer(db, { token: ai.next.round, asset_id: "2", from: next.from - 4 }, at);
    const drawn = (await unseal(ai.next.round, SECRET))!;
    const row = {
        token: (await unseal(sign.round, SECRET))!.id,
        example_id: String(sign.id),
        asset_ids: JSON.stringify(["0", "1", "2", "3"]),
        display_order: JSON.stringify(order(sign.text)),
        ai_pick: String(sign.ai!.pick),
        fallback: null,
        model: SERVER.SIGN.model,
        prompt_version: SERVER.SIGN.promptVersion,
        created_at: date,
        expires_at: date + 30 * DAY,
        answered_at: date,
        cost_usd: 0,
        latency_ms: null,
        human_pick: "1",
        atypical: "yes",
        media_kind: "times",
        set_type: "daily",
        error: null,
        card_0_flags: null,
        card_1_flags: null,
        card_2_flags: null,
        card_3_flags: null,
        year_off: 3,
    };
    assert.deepEqual(db.rows(gameRows), [
        row,
        {
            ...row,
            token: drawn.id,
            example_id: null,
            display_order: JSON.stringify(order(ai.next.text)),
            ai_pick: null,
            cost_usd: drawn.cost_usd,
            latency_ms: drawn.latency_ms,
            human_pick: "2",
            atypical: null,
            set_type: "user",
            year_off: 4,
        },
    ]);
});

test("a game answer without a year is refused and a round lives 30 days", async (t) => {
    const db = d1(t);
    const token = await dailyRound(db);
    const body = { token, asset_id: "0", from: 1983 };
    for (const from of [undefined, SIGN.years[0] - 1, SIGN.years[1] + 1])
        assert.deepEqual(await choose(db, { ...body, from }, SECRET, NOW), invalid, String(from));
    assert.deepEqual(await choose(db, body, SECRET, NOW + 30 * DAY), {
        status: 410,
        body: { error: flow.expired },
    });
    assert.deepEqual(db.rows(gameRows), []);
    await answer(db, body, NOW + 30 * DAY - 1);
    assert.equal(db.rows(gameRows).length, 1);
});

test("games do not change the meme chart", async (t) => {
    const db = d1(t);
    const before = await stats(db);
    const token = await dailyRound(db);
    const reply = await answer(db, { token, asset_id: "1", from: 1983, atypical: "yes" });
    assert.deepEqual(reply.stats, before);
    assert.deepEqual(await stats(db), before);
});

test("a like adds one to a daily sign and an unknown sign is refused", async (t) => {
    const db = d1(t);
    assert.deepEqual(await like(db, { sign: 2 }, SECRET), { status: 200, body: { likes: 1 } });
    assert.deepEqual(await like(db, { sign: 2 }, SECRET), { status: 200, body: { likes: 2 } });
    const n = dailyNames(db).length;
    assert.deepEqual(await like(db, { sign: n + 1 }, SECRET), invalid);
    assert.deepEqual(db.rows(likes), [{ n, likes: 2 }]);
});

test("a liked AI sign becomes one row of its own type, also when it is sent twice", async (t) => {
    const db = d1(t);
    const one = await made(t, NOW, SECRET, db);
    const two = await made(t, NOW + 1, SECRET, db);
    for (const body of [
        { sign: one.next.id, token: one.next.token, ai: one.ai },
        { sign: two.next.id, token: two.next.token },
    ])
        for (let i = 0; i < 2; i++)
            assert.deepEqual(await like(db, body, SECRET), { status: 200, body: { likes: 1 } });
    const row = {
        type: "user",
        id: NOW,
        year_from: next.from,
        year_to: next.to,
        text: JSON.stringify(one.next.text),
        svg,
        ai_pick: one.ai.pick,
        ai_from: one.ai.from,
        likes: 1,
        cells: null,
        born: null,
        dies: null,
    };
    assert.deepEqual(db.rows(userSigns), [
        row,
        { ...row, id: NOW + 1, ai_pick: null, ai_from: null },
    ]);
});

test("only a sign made by the app can be stored", async (t) => {
    const db = d1(t);
    const other = await made(t, NOW, "other-secret");
    const round = await createRounds(
        async () => ({ ids: [...PRESETS.image.balanced], captions: ["a", "b", "c", "d"] }),
        {
            text: "x",
            example_id: null,
            emotion: null,
            media: "image",
            exclude: [],
            sets: ["balanced"],
        },
        SECRET,
    ).next();
    for (const token of ["x.y", other.next.token, round.value!.token])
        assert.deepEqual(await like(db, { sign: NOW, token }, SECRET), invalid);
    assert.deepEqual(db.rows(likes), [{ n: dailyNames(db).length, likes: 0 }]);
});

test("the request for a sign numbers the names alphabetically, takes them all as taken and names every daily sign", async (t) => {
    const db = d1(t);
    const { client, sent } = fake();
    await make(client, db, { ...asked, born: "1979-1988" }, SECRET, NOW);
    const names = ["Pralka", "Frania", "Junak", "Komar"];
    await make(client, db, { ...asked, names }, SECRET, NOW);
    const [first, second] = sent;
    assert.deepEqual(
        [first!.model, first!.max_tokens, first!.output_config.effort],
        [SERVER.SIGN.model, SERVER.MAX_TOKENS, SERVER.SIGN.effort],
    );
    assert.equal(first!.output_config.format.type, "json_schema");
    assert.deepEqual(second!.output_config.format, first!.output_config.format);
    const text = String(first!.messages[0]!.content);
    assert.ok(text.includes(asked.picture));
    assert.match(text, /\b13\b/);
    assert.match(text, /\b1991\b/);
    assert.doesNotMatch(text, /1979/);
    const sorted = ["Lampa", "Łódka", "Walkman", "Zorro"];
    assert.match(text, new RegExp(sorted.map((n, i) => `${i}\\D{0,4}${n}`).join("\\D*")));
    const count = (name: string) => text.split(name).length - 1;
    const others = [...new Set(["Yeti", ...dailyNames(db)])].filter((n) => !sorted.includes(n));
    for (const name of others) assert.equal(count(name), 1, name);
    for (const name of sorted) assert.ok(count(name) <= 2, name);
    const at = sorted.map((n) => text.lastIndexOf(n));
    assert.deepEqual(
        at,
        [...at].sort((a, b) => a - b),
    );
    for (const name of others) assert.ok(text.indexOf(name) > at.at(-1)!, name);
});

test("a made sign comes with the AI's answer for the picture and a token", async (t) => {
    const db = d1(t);
    const res = await make(fake().client, db, asked, SECRET, NOW);
    const { ai, next: sign } = res.body as Made;
    const { token, round, ...rest } = sign;
    const { id, latency_ms, cost_usd, ...sealed } = (await unseal(round, SECRET))!;
    assert.deepEqual(sealed, {
        example_id: null,
        asset_ids: ["0", "1", "2", "3"],
        display_order: order(sign.text),
        ai_pick: null,
        fallback: null,
        model: SERVER.SIGN.model,
        prompt_version: SERVER.SIGN.promptVersion,
        created_at: NOW,
        expires_at: NOW + 30 * DAY,
        media_kind: "times",
        set_type: "user",
        from: next.from,
    });
    assert.deepEqual([typeof id, typeof latency_ms, cost_usd > 0], ["string", "number", true]);
    assert.equal(res.status, 200);
    assert.deepEqual(ai, { pick: 2, from: 1990 });
    assert.deepEqual(rest, {
        id: NOW,
        from: next.from,
        to: next.to,
        text: [next.name, next.wrong1, next.wrong2, next.wrong3, next.note],
        svg,
        likes: 0,
    });
    assert.equal((await like(db, { sign: NOW, token }, SECRET)).status, 200);
    const late = await make(fake(reply({}, 2000)).client, db, asked, SECRET, NOW);
    assert.equal((late.body as Made).ai.from, SIGN.years[1] - asked.width + 1);
});

test("a reply that breaks the rules is refused", async (t) => {
    const db = d1(t);
    const ask = (out: unknown, stop?: string) =>
        make(fake(out, stop).client, db, asked, SECRET, NOW);
    assert.equal((await ask(reply())).status, 200);
    const spaced = { ...asked, played: ["any\ntext\tat\u00a0all"] };
    assert.deepEqual(await make(fake().client, db, spaced, SECRET, NOW), invalid);
    for (const stop of ["max_tokens", "refusal", "schema_enforcement_failed"])
        await assert.rejects(ask(reply(), stop), { message: stop });
    await assert.rejects(ask("not JSON"));
    const tag = (inner: string) => svg.replace("</svg>", `${inner}</svg>`);
    for (const own of [
        { name: "a b c d" },
        { name: "a\u00a0b c d" },
        { wrong1: next.name },
        { name: asked.names[0]! },
        { from: SIGN.made[0] - 1 },
        { to: SIGN.made[1] + 1 },
        { from: next.to, to: next.from },
        { note: "" },
        { svg: tag("<g></g>".repeat(SERVER.SIGN.svgMax / 7)) },
        { svg: svg.replace(/ xmlns="[^"]*"/, "") },
        { svg: tag("<script></script>") },
        { svg: tag('<image href="x"/>') },
        { svg: tag("<!-- x -->") },
    ])
        await assert.rejects(ask(reply(own)), JSON.stringify(own).slice(0, 80));
});

test("signs have a limiter of their own and answer 503 without a key", async (t) => {
    const allow = { limit: async () => ({ success: true }) };
    const deny = { limit: async () => ({ success: false }) };
    const db = d1(t);
    const call = async (path: string, body: unknown, limits: Record<string, typeof allow>) => {
        const env = { MEME_DB: db, ANTHROPIC_API_KEY: "", RL_ROUNDS: allow, ...limits };
        const req = new Request(`https://meme.test${path}`, {
            method: "POST",
            body: JSON.stringify(body),
        });
        const res = await api(req, env as unknown as Env);
        return { status: res.status, body: await res.json() };
    };
    for (const records of [allow, deny]) {
        const signs = records === allow ? deny : allow;
        for (const path of [ROUTES.plays, ROUTES.likes, ROUTES.signs]) {
            const limited = (path === ROUTES.signs) === (signs === deny);
            const res = await call(path, "x", { RL_RECORDS: records, RL_SIGNS: signs });
            assert.equal(res.status === 429, limited, path);
        }
    }
    const free = { RL_RECORDS: allow, RL_SIGNS: allow };
    const long = { sign: 1, rest: "x".repeat(SERVER.BODY_MAX) };
    assert.equal((await call(ROUTES.likes, long, free)).status, 200);
    assert.equal((await call(ROUTES.plays, long, free)).status, 413);
    assert.deepEqual(await call(ROUTES.signs, asked, free), {
        status: 503,
        body: { error: flow.retry },
    });
});

test("the score is 50 for the name and 50 minus 10 for every year off", () => {
    for (const [pick, off, points] of [
        [0, 0, 100],
        [0, 3, 70],
        [0, 5, 50],
        [0, 7, 50],
        [1, 0, 50],
        [2, 3, 20],
        [3, 7, 0],
    ] as const)
        assert.equal(score(pick, off), points, `${pick} ${off}`);
});

test("the birth years follow the answers and the next sign aims at them", () => {
    const times = (n: number, year: number, hit: boolean, off: number) =>
        Array.from({ length: n }, () => ({ from: year, to: year, hit, off }));
    for (const [games, range, year] of [
        [[], [1940, 1996], 1983],
        [times(10, 1984, true, 0), [1953, 1973], 1983],
        [times(10, 1984, false, 5), [1979, 2004], 1998],
        [times(10, 2000, true, 0), [1969, 1989], 1985],
        [[...times(6, 1999, true, 0), ...times(6, 1985, false, 4)], [1980, 1989], 1991],
        [[...times(500, 1984, true, 0), ...times(500, 1984, false, 5)], [1979, 2004], 1998],
    ] as const) {
        assert.deepEqual(born([...games]), range);
        assert.equal(nextYear([...games]), year);
    }
});

test("statistics of the game appear with the minimum of finished daily games, and a small group gives no share", async (t) => {
    const db = d1(t);
    const least = SERVER.STATS_MIN_ROUNDS;
    const { ai_pick, ai_from, year_from } = db.rows(
        "SELECT ai_pick, ai_from, year_from FROM signs WHERE type = 'daily' AND id = 1",
    )[0] as Record<"ai_pick" | "ai_from" | "year_from", number>;
    const add = async (n: number, pick: number, off: number, atypical: string) => {
        for (let i = 0; i < n; i++) await recorded(db, { pick, from: year_from + off, atypical });
    };
    await add(least - 5, 0, 2, "yes");
    await add(4, 1, 2, "yes");
    const ai = await made(t, NOW, SECRET, db);
    await answer(db, { token: ai.next.round, asset_id: "3", from: 2005, atypical: "yes" });
    assert.equal(await signStats(db, NOW + DAY), null);
    await add(1, 1, 2, "yes");
    await add(5, 1, 7, "no");
    assert.equal(await signStats(db, NOW), null);
    const differ = (ai_pick === 0 ? 0 : least - 5) + (ai_pick === 1 ? 0 : 5);
    const none = { rounds: 0, same: 0, different: 0 };
    assert.deepEqual(await signStats(db, NOW + DAY), {
        groups: {
            yes: { rounds: least, same: least - differ, different: differ },
            no: { rounds: 5, same: 0, different: 0 },
            unknown: none,
            skipped: none,
        },
        off: (2 * least + 7 * 5) / (least + 5),
        aiOff: Math.abs(ai_from - year_from),
        hits: (100 * (least - 5)) / (least + 5),
        aiHits: ai_pick === 0 ? 100 : 0,
    });
});

test("statistics of the game read only games, through their index", async (t) => {
    const db = d1(t);
    const sent: string[] = [];
    await signStats(
        {
            ...db,
            prepare: (sql: string) => (sent.push(sql), db.prepare(sql)),
        } as unknown as D1Database,
        NOW,
    );
    const plan = db.rows(`EXPLAIN QUERY PLAN ${sent[0]}`);
    assert.match(plan.map((r) => r.detail).join("\n"), /\brounds_times\b/);
});

test("statistics of the game are counted once a day when there are enough games", async (t) => {
    const db = d1(t);
    let queries = 0;
    const counting = {
        ...db,
        prepare: (sql: string) => (queries++, db.prepare(sql)),
    } as unknown as D1Database;
    assert.equal(await signStats(counting, NOW + DAY), null);
    for (let i = 0; i < SERVER.STATS_MIN_ROUNDS; i++) await recorded(db);
    const counted = await signStats(counting, NOW + DAY);
    assert.ok(counted);
    assert.equal(await signStats(counting, NOW + DAY + 60_000), counted);
    assert.equal(queries, 2);
    await signStats(counting, NOW + 2 * DAY);
    assert.equal(queries, 3);
});

test("the games counted before become one row each, dated with the day of their sign", (t) => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    const run = (file: string) => db.exec(readFileSync(`migrations/${file}`, "utf8"));
    const files = readdirSync("migrations").sort();
    files.filter((file) => file < "0009").forEach(run);
    db.exec(
        `INSERT INTO plays VALUES (3, 'yes', 2, 1, 0, 0, 7), (3, '', 0, 0, 0, 1, 4), (5, 'no', 1, 0, 1, 0, 3)`,
    );
    run("0009_games.sql");
    const rows = (sql: string) =>
        db
            .prepare(sql)
            .all()
            .map((r) => Object.values(r));
    assert.deepEqual(
        rows(
            "SELECT example_id, atypical, human_pick, COUNT(*) FROM rounds GROUP BY 1, 2, 3 ORDER BY 1, 2, 3",
        ),
        [
            ["3", null, "3", 1],
            ["3", "yes", "0", 2],
            ["3", "yes", "1", 1],
            ["5", "no", "0", 1],
            ["5", "no", "2", 1],
        ],
    );
    assert.deepEqual(
        rows("SELECT example_id, atypical, SUM(year_off) FROM rounds GROUP BY 1, 2 ORDER BY 1, 2"),
        [
            ["3", null, 4],
            ["3", "yes", 7],
            ["5", "no", 3],
        ],
    );
    const shared = [
        JSON.stringify(["0", "1", "2", "3"]),
        JSON.stringify(["0", "1", "2", "3"]),
        SERVER.SIGN.model,
        SERVER.SIGN.promptVersion,
        "times",
        "daily",
    ];
    const ai = (sign: number) =>
        String(rows(`SELECT ai_pick FROM signs WHERE type = 'daily' AND id = ${sign}`)[0]![0]);
    const day = (sign: number) => Date.parse(SERVER.SIGN.firstDay) + (sign - 1) * DAY;
    assert.deepEqual(
        rows(
            "SELECT DISTINCT example_id, ai_pick, asset_ids, display_order, model, prompt_version, media_kind, set_type, created_at, expires_at, answered_at FROM rounds ORDER BY 1",
        ),
        [3, 5].map((sign) => [String(sign), ai(sign), ...shared, day(sign), day(sign), day(sign)]),
    );
    assert.deepEqual(rows("SELECT COUNT(DISTINCT token) FROM rounds"), [[6]]);
});

test("a state that cannot be read falls back to the start and a stored one is laid over it", (t) => {
    const fallback = { user: "", day: 0 };
    const stored = (getItem: () => string | null) => {
        Object.defineProperty(globalThis, "localStorage", {
            configurable: true,
            value: { getItem },
        });
        return restore("key", fallback);
    };
    t.after(() => Reflect.deleteProperty(globalThis, "localStorage"));
    const broken = () => {
        throw new Error("SecurityError");
    };
    for (const getItem of [broken, () => null, () => "{"])
        assert.deepEqual(stored(getItem), fallback);
    assert.deepEqual(
        stored(() => '{"user":"Ala"}'),
        { ...fallback, user: "Ala" },
    );
});

const HOUR = 60 * 60_000;
const LATER = NOW + 40 * DAY;
type Life = { name?: string; born: number; dies: number; round: string; receipt?: string };
const alive = async (db: D1Database, now = LATER, body: object = {}) =>
    (await life(db, body, SECRET, now)).body as Life;
const lifeRows = "SELECT * FROM rounds WHERE media_kind = 'life'";
const signRows = "SELECT id, likes, born, dies FROM signs ORDER BY type, id";
const liked = async (db: D1Database, likes: Record<number, number>) => {
    for (const [id, n] of Object.entries(likes))
        await db.prepare("UPDATE signs SET likes = ? WHERE id = ?").bind(n, Number(id)).run();
};

test("the most liked played sign that is no puzzle of today or the next five days starts a full life", async (t) => {
    for (const [now, likes, id] of [
        [LATER, { 11: 9, 16: 9, 17: 5, 20: 3 }, 17],
        [NOW + 10 * DAY, { 20: 9, 3: 5 }, 3],
    ] as const) {
        const db = d1(t);
        await liked(db, likes);
        const { name, born, dies } = await alive(db, now);
        assert.deepEqual([name, born, dies], [dailyNames(db)[id - 1], now, now + LIFE.fullMs]);
    }
});

test("nothing lives on the first day of the game", async (t) => {
    assert.deepEqual(await life(d1(t), {}, SECRET, NOW), {
        status: 200,
        body: { receipt: undefined },
    });
});

test("a sign of life adds a day when half the life is left and never gives more than a full life", async (t) => {
    const db = d1(t);
    const first = await alive(db);
    assert.equal((await alive(db, LATER, { token: first.round })).dies, first.dies);
    const half = LATER + LIFE.fullMs / 2;
    const { round } = await alive(db, half);
    assert.equal((await alive(db, half, { token: round })).dies, first.dies + LIFE.signMs);
});

test("a life that begins in the last hour of a day in winter or before the spring time change is not shortened and ends before its puzzle day", async (t) => {
    for (const time of ["2027-02-09T23:30:00+01:00", "2027-03-27T23:30:00+01:00"]) {
        const now = Date.parse(time);
        const db = d1(t);
        const soon = (await today(db, SECRET, now + 5 * DAY)).sign.id;
        await liked(db, { [soon]: 9 });
        const { name, round, dies } = await alive(db, now);
        const after = await alive(db, now, { token: round });
        assert.equal(after.dies, dies);
        assert.notEqual((await today(db, SECRET, dies - 1)).sign.text[0], name);
    }
});

test("a sign of life is one like and one round row without the time of day", async (t) => {
    const db = d1(t);
    const { round } = await alive(db);
    const sealed = (await unseal(round, SECRET))!;
    const now = LATER + DAY;
    await alive(db, now, { token: round, atypical: "yes" });
    assert.deepEqual(db.rows(likes), [{ n: dailyNames(db).length, likes: 1 }]);
    const rows = db.rows(lifeRows);
    assert.equal(rows.length, 1);
    const { created_at, answered_at, expires_at, atypical, set_type, ai_pick } = rows[0]!;
    assert.deepEqual(
        [created_at, answered_at, expires_at, atypical, set_type, ai_pick],
        [dateOf(LATER), dateOf(now), dateOf(sealed.expires_at), "yes", null, null],
    );
    const flags = [0, 1, 2, 3].map((i) => rows[0]![`card_${i}_flags`]);
    assert.deepEqual(flags, [null, null, null, null]);
});

test("the same token counts once and two different tokens both count", async (t) => {
    const db = d1(t);
    const one = await alive(db);
    const two = await alive(db);
    const now = LATER + 2 * DAY;
    await alive(db, now, { token: one.round });
    const saved = [db.rows(signRows), db.rows(lifeRows)];
    await alive(db, now, { token: one.round });
    assert.deepEqual([db.rows(signRows), db.rows(lifeRows)], saved);
    const { dies } = await alive(db, now, { token: two.round });
    assert.equal(dies, one.dies + 2 * LIFE.signMs);
    assert.deepEqual(db.rows(likes), [{ n: dailyNames(db).length, likes: 2 }]);
    assert.equal(db.rows(lifeRows).length, 2);
});

test("two callers after the last life ran out bring one new picture to life", async (t) => {
    const db = d1(t);
    const old = await alive(db);
    const [one, two] = await Promise.all([alive(db, old.dies), alive(db, old.dies)]);
    assert.notEqual(one.name, old.name);
    assert.deepEqual([two.name, two.dies], [one.name, old.dies + LIFE.fullMs]);
    assert.deepEqual(await lifeStats(db, old.dies), {
        living: { name: one.name, days: 0, alive: true },
        longest: 4,
        past: [{ name: old.name, days: 4, alive: false }],
    });
});

test("a life ends just before its picture is the puzzle again, in winter and in summer time", async (t) => {
    for (const start of [LATER, NOW + 68 * DAY]) {
        const db = d1(t);
        const puzzle = async (now: number) => (await today(db, SECRET, now)).sign.text[0];
        const { name } = await alive(db, start);
        let end = 0;
        for (let now = start; ; now += DAY / 2) {
            const state = await alive(db, now);
            if (state.name !== name) break;
            end = (await alive(db, now, { token: state.round })).dies;
            assert.notEqual(await puzzle(end - 1), name);
        }
        assert.equal(await puzzle(end + 2 * HOUR), name);
    }
});

test("an unknown, expired, meme or game token or one of a picture that is gone gets 410 and writes nothing", async (t) => {
    const db = d1(t);
    const { round, dies } = await alive(db);
    const { expires_at } = (await unseal(round, SECRET))!;
    const meme = await createRounds(
        async () => ({ ids: [...PRESETS.image.balanced], captions: ["a", "b", "c", "d"] }),
        {
            text: "x",
            example_id: null,
            emotion: null,
            media: "image",
            exclude: [],
            sets: ["balanced"],
        },
        SECRET,
        LATER,
    ).next();
    const saved = db.rows(signRows);
    for (const [token, now] of [
        ["x.y", LATER],
        [round, dies],
        [round, expires_at],
        [meme.value!.token, LATER],
        [await dailyRound(db, LATER), LATER],
    ] as const)
        assert.deepEqual(await life(db, { token }, SECRET, now), {
            status: 410,
            body: { error: flow.expired },
        });
    assert.deepEqual([db.rows(signRows), db.rows(lifeRows)], [saved, []]);
});

test("the route of Znak życia answers with the day in Warsaw and the picture drawn in characters", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-02-10T00:30:00+01:00") });
    const db = d1(t);
    await db.prepare("UPDATE signs SET likes = 9, cells = NULL WHERE id = 1").run();
    const free = { limit: async () => ({ success: true }) };
    const env = { MEME_DB: db, RL_RECORDS: free } as unknown as Env;
    const request = new Request(`https://x${ROUTES.life}`, { method: "POST", body: "{}" });
    const reply = await api(request, env);
    const body = (await reply.json()) as { day: number; cells: string };
    assert.deepEqual([reply.status, body.day], [200, 40]);
    assert.match(body.cells, /\S/);
});

test("a late answer fills the row of a sign of life and its receipt saves no username", async (t) => {
    const db = d1(t);
    const { round } = await alive(db);
    const { receipt } = await alive(db, LATER, { token: round });
    assert.equal((await save(db, { receipt, atypical: "no" }, SECRET, LATER)).status, 200);
    assert.deepEqual(
        db.rows(lifeRows).map((r) => r.atypical),
        ["no"],
    );
    assert.deepEqual(await play(db, { receipt, user: "Ala" }, SECRET, LATER), invalid);
    assert.deepEqual(db.rows(boardRows), []);
});

test("signs of life change neither the meme chart nor the analysis", async (t) => {
    const db = d1(t);
    const queries = readFileSync("analysis/activity.sql", "utf8")
        .split(/;\s*(?:\n|$)/)
        .filter((q) => q.trim());
    const analysis = async () => [await stats(db), queries.map((q) => db.rows(q))];
    const meme = await createRounds(
        async () => ({ ids: [...PRESETS.image.balanced], captions: ["a", "b", "c", "d"] }),
        {
            text: "x",
            example_id: null,
            emotion: null,
            media: "image",
            exclude: [],
            sets: ["balanced"],
        },
        SECRET,
        LATER,
    ).next();
    const { token, options } = meme.value!;
    await answer(db, { token, asset_id: options[0]!.asset_id, atypical: "yes" }, LATER);
    const before = await analysis();
    for (const atypical of ["yes", undefined])
        await alive(db, LATER, { token: (await alive(db)).round, atypical });
    assert.equal(db.rows(lifeRows).length, 2);
    assert.deepEqual(await analysis(), before);
});

test("there are no life statistics while nothing has lived", async (t) => {
    const db = d1(t);
    await alive(db, NOW);
    assert.equal(await lifeStats(db, LATER), null);
});

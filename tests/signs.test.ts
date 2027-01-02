import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import { api } from "../src/lib/api.ts";
import { LIFE, PRESETS, ROUTES, SERVER, SIGN } from "../src/lib/config.ts";
import { restore } from "../src/lib/preferences.ts";
import { choose, createRounds, save, seal, unseal } from "../src/lib/rounds.ts";
import { born, names, nextYear, score } from "../src/lib/score.ts";
import {
    life,
    lifeStats,
    like,
    next,
    play,
    signStats,
    today,
    type Sign,
} from "../src/lib/signs.ts";
import { dateOf, stats } from "../src/lib/stats.ts";
import { COPY } from "../src/lib/translations.ts";
import { d1 } from "./d1.ts";

const SECRET = "test-secret";
const { errors, flow } = COPY.pl;
const DAY = 24 * 60 * 60_000;
const midnight = Date.parse(`${SERVER.SIGN.firstDay}T00:00:00+01:00`);
const NOW = midnight + DAY / 2;
const invalid = { status: 400, body: { error: errors.invalid } };

const game: {
    pick: number;
    from: number;
    at: number;
    sharpened?: number;
    atypical?: string;
} = {
    pick: 0,
    from: 1985,
    at: NOW,
};
const boardRows = "SELECT day, score, at, user FROM board ORDER BY at";
const gameRows =
    "SELECT token, example_id, asset_ids, display_order, ai_pick, fallback, model, prompt_version, created_at, expires_at, answered_at, cost_usd, latency_ms, human_pick, atypical, media_kind, set_type, error, card_0_flags, card_1_flags, card_2_flags, card_3_flags, year_off, sharpened FROM rounds ORDER BY set_type";
const likes = "SELECT COUNT(*) AS n, SUM(likes) AS likes FROM signs WHERE type = 'daily'";
const dailyNames = (db: ReturnType<typeof d1>) =>
    db
        .rows("SELECT text FROM signs WHERE type = 'daily' ORDER BY id")
        .map((r) => (JSON.parse(r.text as string) as string[])[0]!);

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
const stock = (
    db: D1Database,
    id: number,
    name: string,
    year: number,
    cells: string | null = "#",
) =>
    db
        .prepare(
            "INSERT INTO signs (type, id, year_from, year_to, text, svg, ai_pick, ai_from, cells) VALUES ('user', ?, ?, ?, ?, ?, 0, ?, ?)",
        )
        .bind(id, year, year + 4, JSON.stringify([name, "b", "c", "d", "e"]), svg, year, cells)
        .run();
const bare = (t: TestContext) => {
    const db = d1(t);
    void db.prepare("DELETE FROM signs WHERE type = 'user'").run();
    return db;
};
const ask = async (db: D1Database, played: string[], year = 1990, now = NOW) => {
    const res = await next(db, { played, year }, SECRET, now);
    assert.equal(res.status, 200);
    return (res.body as { next: Sign | null }).next;
};

type Reply = { human_pick: string; receipt: string; stats: object };
const answer = async (db: D1Database, body: object, now = NOW) => {
    const res = await choose(db, body, SECRET, now);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body as Reply;
};
const dailyRound = async (db: D1Database, now = NOW) => (await today(db, SECRET, now)).sign.round!;
const recorded = async (db: D1Database, own: Partial<typeof game> = {}) => {
    const { pick, from, at, sharpened, atypical } = { ...game, ...own };
    const token = await dailyRound(db, at);
    const body = { token, asset_id: String(pick), from, sharpened, atypical };
    return (await answer(db, body, at)).receipt;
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
    const best = { user: "Ola", score: score(0, 0, 16) };
    assert.deepEqual((await today(db, SECRET, NOW)).board, [best]);
    assert.deepEqual(db.rows(boardRows), [{ day: 0, at: NOW, ...best }]);
});

test("a saved username gets the score and the time of the recorded game, and a repeated request changes nothing", async (t) => {
    const db = d1(t);
    const receipt = await recorded(db, { atypical: "yes" });
    const save = (own: object) => play(db, { receipt, ...own }, SECRET, NOW + 60_000);
    const saved = { status: 200, body: { board: [{ user: "Ala", score: score(0, 0, 16) }] } };
    assert.deepEqual(await save({ user: "  Ala ", score: 999, pick: 1 }), saved);
    const row = { day: 0, score: score(0, 0, 16), at: NOW, user: "Ala" };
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
        { user: "early", score: score(0, 0, 16) },
        { user: "late", score: score(0, 0, 16) },
        { user: "low", score: score(1, 0, 16) },
    ];
    assert.deepEqual(last!.body, { board });
    assert.deepEqual((await today(db, SECRET, NOW)).board, board);
});

test("a username is saved only with the receipt of an answered daily game of today", async (t) => {
    const db = bare(t);
    const receipt = await recorded(db);
    const save = (body: object, now = NOW) => play(db, body, SECRET, now);
    const gone = { status: 410, body: { error: flow.expired } };
    const old = { sign: 1, pick: 0, from: 1983, at: NOW, user: "Ala" };
    assert.deepEqual(await save({ user: "Ala" }), gone);
    assert.deepEqual(await save({ receipt: "x.y", user: "Ala" }), gone);
    assert.deepEqual(await save(old), gone);
    assert.deepEqual(await save({ receipt, user: "Ala" }, NOW + DAY), gone);
    await stock(db, 1001, "Trzepak", 1986);
    const other = (await ask(db, []))!;
    const drawn = await answer(db, { token: other.round, asset_id: "0", from: 1990 });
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

test("a game is one row without the hour, and a repeated answer keeps the first pick and year", async (t) => {
    const db = bare(t);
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
    await stock(db, 1001, "Trzepak", 1986);
    const other = (await ask(db, [], 1990, at))!;
    const late = { token: other.round, asset_id: "2", from: other.from - 4, sharpened: 1 };
    await answer(db, late, at);
    const drawn = (await unseal(other.round, SECRET))!;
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
        sharpened: null,
    };
    assert.deepEqual(db.rows(gameRows), [
        row,
        {
            ...row,
            token: drawn.id,
            example_id: "1001",
            display_order: JSON.stringify(order(other.text)),
            ai_pick: "0",
            human_pick: "2",
            atypical: null,
            set_type: "user",
            year_off: 4,
            sharpened: 1,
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

test("a like adds one to a daily sign or one of the stock, and any other sign is refused", async (t) => {
    const db = bare(t);
    assert.deepEqual(await like(db, { sign: 2 }, SECRET), { status: 200, body: { likes: 1 } });
    assert.deepEqual(await like(db, { sign: 2 }, SECRET), { status: 200, body: { likes: 2 } });
    const n = dailyNames(db).length;
    await stock(db, 1001, "Trzepak", 1986);
    await stock(db, 9001, "Seksmisja", 1984, null);
    assert.deepEqual(await like(db, { sign: 1001 }), { status: 200, body: { likes: 1 } });
    for (const sign of [n + 1, 9001]) assert.deepEqual(await like(db, { sign }), invalid);
    assert.deepEqual(db.rows(likes), [{ n, likes: 2 }]);
});

test("the next sign is a past day nearest to the year asked for, then the stock, never a played one, today's or a later one", async (t) => {
    const db = bare(t);
    const now = NOW + 4 * DAY;
    const past = dailyNames(db).slice(0, 4);
    await stock(db, 1001, "Trzepak", 1986);
    await stock(db, 1002, "Pralka", 1972);
    await stock(db, 9001, "Seksmisja", 1984, null);
    const seen: string[] = [];
    for (let sign; (sign = await ask(db, seen, 1974, now));) seen.push(sign.text[0]!);
    const middle = (name: string) => {
        const [row] = db.rows(
            `SELECT year_from + year_to AS sum FROM signs WHERE json_extract(text, '$[0]') = '${name}'`,
        );
        return Math.abs(Number(row!.sum) - 2 * 1974);
    };
    assert.deepEqual(seen, [...past.sort((a, b) => middle(a) - middle(b)), "Pralka", "Trzepak"]);
});

test("a game of a past day counts for its sign and never for the board of today", async (t) => {
    const db = d1(t);
    const sign = (await ask(db, [], 1990, NOW + DAY))!;
    assert.equal(sign.id, 1);
    const body = { token: sign.round, asset_id: "0", from: sign.from };
    const { receipt } = await answer(db, body, NOW + DAY);
    assert.deepEqual(await play(db, { receipt, user: "Ala" }, SECRET, NOW + DAY), invalid);
    assert.deepEqual(
        db.rows(gameRows).map((r) => [r.example_id, r.set_type]),
        [["1", "user"]],
    );
});

test("the next sign comes without a key, and a request with missing or invalid fields is refused", async (t) => {
    const allow = { limit: async () => ({ success: true }) };
    const env = { MEME_DB: d1(t), ANTHROPIC_API_KEY: "", RL_RECORDS: allow } as unknown as Env;
    const call = async (path: string, body: unknown) => {
        const init = { method: "POST", body: JSON.stringify(body) };
        const res = await api(new Request(`https://meme.test${path}`, init), env);
        return [res.status, await res.json()];
    };
    const played = ["Walkman"];
    assert.deepEqual(await call(ROUTES.signs, { played, year: 1990 }).then(([s]) => s), 200);
    for (const body of [{}, { played }, { played, year: 1900 }, { played: [1], year: 1990 }])
        assert.deepEqual(await call(ROUTES.signs, body), [400, invalid.body]);
    const long = { sign: 1, rest: "x".repeat(SERVER.BODY_MAX) };
    assert.equal((await call(ROUTES.plays, long))[0], 413);
});

test("the score is 50 for the name and 50 for the years, spread over the window, at most 10 for every year off", () => {
    for (const [pick, off, width, points] of [
        [0, 0, 1, 100],
        [0, 5, 1, 50],
        [3, 7, 1, 0],
        [1, 2, 1, 30],
        [1, 2, 5, 30],
        [1, 2, 11, 41],
        [1, 11, 11, 0],
    ] as const)
        assert.equal(score(pick, off, width), points, `${pick} ${off} ${width}`);
    assert.deepEqual([score(0, 0, 1, 1), score(1, 0, 1, 1), score(1, 9, 1, 1)], [90, 40, 0]);
});

test("a sharpened picture costs its points on the board too, and only once", async (t) => {
    const db = d1(t);
    const receipt = await recorded(db, { sharpened: 1 });
    const { body } = await play(db, { receipt, user: "Ala" }, SECRET, NOW);
    assert.deepEqual(body, { board: [{ user: "Ala", score: 90 }] });
    const token = await dailyRound(db);
    const wrong = { token, asset_id: "0", from: 1985, sharpened: 2 };
    assert.deepEqual(await choose(db, wrong, SECRET, NOW), invalid);
});

test("the board counts the years by the window of the sign, and a round sealed without its last year by the old rule", async (t) => {
    for (const [name, off, points, old] of [
        ["Maluch", 2, 91, 80],
        ["Zaćmienie Słońca", 2, 80, 80],
    ] as const) {
        const db = d1(t);
        const at = NOW + dailyNames(db).indexOf(name) * DAY;
        const from = (await today(db, SECRET, at)).sign.from + off;
        const receipt = await recorded(db, { at, from });
        const before = { ...(await unseal(receipt, SECRET))!, to: undefined };
        for (const [sealed, score] of [
            [await seal(before, SECRET), old],
            [receipt, points],
        ] as const) {
            await db.prepare("DELETE FROM board").run();
            const { body } = await play(db, { receipt: sealed, user: "Ala" }, SECRET, at);
            assert.deepEqual(body, { board: [{ user: "Ala", score }] }, name);
        }
    }
});

test("every daily sign lies within the years of the game and only an event has one year", (t) => {
    const rows = d1(t).rows(
        "SELECT json_extract(text, '$[0]') AS name, year_from, year_to FROM signs WHERE type = 'daily' ORDER BY id",
    ) as { name: string; year_from: number; year_to: number }[];
    for (const { name, year_from, year_to } of rows)
        assert.ok(
            SIGN.years[0] <= year_from && year_from <= year_to && year_to <= SIGN.years[1],
            name,
        );
    assert.deepEqual(
        rows.filter((r) => r.year_from === r.year_to).map((r) => r.name),
        [
            "Zaćmienie Słońca",
            "Premiera Pana Kleksa",
            "Pierwszy McDonald's",
            "Denominacja złotego",
            "Titanic w kinach",
        ],
    );
});

test("the birth years follow the answers and the next sign aims at them", () => {
    const times = (n: number, year: number, hit: boolean, off: number) =>
        Array.from({ length: n }, () => ({ from: year, to: year, hit, off }));
    for (const [games, range, year] of [
        [[], [1940, 1996], 1987],
        [times(10, 1984, true, 0), [1953, 1973], 1982],
        [times(10, 1984, false, 5), [1979, 2004], 2010],
        [times(10, 2000, true, 0), [1969, 1989], 1998],
        [[...times(6, 1999, true, 0), ...times(6, 1985, false, 4)], [1980, 1989], 2004],
        [[...times(500, 1984, true, 0), ...times(500, 1984, false, 5)], [1979, 2004], 2010],
    ] as const) {
        assert.deepEqual(born([...games]), range);
        assert.equal(nextYear([...games]), year);
    }
});

test("statistics of the game appear with the minimum of finished daily games, and a small group gives no share", async (t) => {
    const db = bare(t);
    const least = SERVER.STATS_MIN_ROUNDS;
    const { ai_pick, ai_from, year_from } = db.rows(
        "SELECT ai_pick, ai_from, year_from FROM signs WHERE type = 'daily' AND id = 1",
    )[0] as Record<"ai_pick" | "ai_from" | "year_from", number>;
    const add = async (n: number, pick: number, off: number, atypical: string) => {
        for (let i = 0; i < n; i++) await recorded(db, { pick, from: year_from + off, atypical });
    };
    await add(least - 5, 0, 2, "yes");
    await add(4, 1, 2, "yes");
    await stock(db, 1001, "Trzepak", 1986);
    const { round } = (await ask(db, []))!;
    await answer(db, { token: round, asset_id: "3", from: 2005, atypical: "yes" });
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
        [NOW + 70 * DAY, { 11: 9, 16: 9, 17: 5, 20: 3 }, 17],
        [NOW + 10 * DAY, { 20: 9, 3: 5 }, 3],
    ] as const) {
        const db = d1(t);
        await liked(db, likes);
        const { name, born, dies } = await alive(db, now);
        assert.deepEqual([name, born, dies], [dailyNames(db)[id - 1], now, now + LIFE.fullMs]);
    }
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

test("games and signs of life change neither the meme chart nor the analysis", async (t) => {
    const db = d1(t);
    const queries = readFileSync("analysis/activity.sql", "utf8")
        .split(/;\s*(?:\n|$)/)
        .filter((q) => q.trim());
    const results = async () => [await stats(db), queries.map((q) => db.rows(q))];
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
    const before = await results();
    await recorded(db, { atypical: "yes" });
    for (const atypical of ["yes", undefined])
        await alive(db, LATER, { token: (await alive(db)).round, atypical });
    assert.equal(db.rows("SELECT token FROM rounds").length, 4);
    assert.deepEqual(await results(), before);
});

test("there are no life statistics while nothing has lived", async (t) => {
    const db = d1(t);
    await alive(db, NOW);
    assert.equal(await lifeStats(db, LATER), null);
});

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { constants as HTTP } from "node:http2";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { api } from "../src/lib/api.ts";
import { CATEGORIES, CONFIG, DEFAULT_LANGUAGE, LANGUAGES, MODES, ROUTES } from "../src/lib/config.ts";
import { checkCatalogue, choose, createRound, ext, haiku, parseInput, request, save, type Asset, type Input } from "../src/lib/rounds.ts";
import { stats } from "../src/lib/stats.ts";
import { COPY, examples } from "../src/lib/translations.ts";

const catalogue = checkCatalogue(JSON.parse(readFileSync("fixtures/catalogue.json", "utf8")), ["raw.githubusercontent.com"]) as [Asset, ...Asset[]];
const [fixture] = catalogue;
const ids = catalogue.map((asset) => asset.asset_id);
const categoryOf = new Map(catalogue.map((asset) => [asset.asset_id, asset.category]));
const selected = CATEGORIES.map((category) => catalogue.find((asset) => asset.category === category)!.asset_id);
const byCategory = Object.fromEntries(CATEGORIES.map((category, i) => [category, selected[i]!])) as Record<(typeof CATEGORIES)[number], string>;
const SECRET = "test-secret";
const receipt = async (db: D1Database, token: string, asset_id: string) =>
    ((await choose(db, { token, asset_id }, SECRET)).body as { receipt: string }).receipt;
const limited = { limit: async () => ({ success: true }) };
const [intent, reply] = MODES;
const input: Input = { mode: intent, text: fixture.meaning, reaction: null, example_id: null };
const origin = new URL(fixture.source_url).origin;

function d1(t: TestContext) {
    const raw = new DatabaseSync(":memory:");
    t.after(() => raw.close());
    for (const migration of readdirSync("migrations").sort()) raw.exec(readFileSync(`migrations/${migration}`, "utf8"));
    const prepare = (sql: string, args: SQLInputValue[] = []): unknown => ({
        bind: (...values: SQLInputValue[]) => prepare(sql, values),
        first: async () => raw.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: raw.prepare(sql).all(...args) }),
        run: async () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
    });
    return { raw, prepare } as unknown as D1Database & { raw: DatabaseSync };
}

test("rounds make one AI call that lists the best meme first and one per category, with no database access", async (t) => {
    const db = d1(t);
    const usage = { input_tokens: 40, cache_creation_input_tokens: 2_000, cache_read_input_tokens: 30_000, output_tokens: 60 };
    const output = (answer: object) => ({ usage, content: [{ type: "text", text: JSON.stringify(answer) }] });
    const best = byCategory.angry;
    const answer = { status: "OK", pick: "angry", ...byCategory };
    const calls: ReturnType<typeof request>[] = [];
    const round = await createRound(haiku({ messages: { create: async (sent) => (calls.push(sent), output(answer)) } }), input, SECRET, Date.now(), catalogue);
    assert.equal(calls.length, 1);
    const [sent] = calls;
    assert.ok(Array.isArray(sent?.system));
    const block = sent.system[1];
    const lines = block?.text.split("\n").slice(1).map((line) => JSON.parse(line));
    assert.deepEqual(lines?.map((line) => [line.id, line.category]), catalogue.map((asset) => [asset.asset_id, asset.category]));
    assert.deepEqual(block?.cache_control, { type: "ephemeral", ttl: "1h" });
    assert.doesNotMatch(String(sent.messages[0]?.content), /\{/);
    const schema = sent.output_config?.format?.schema as { required: string[]; properties: Record<string, { enum: string[] }> };
    assert.deepEqual(schema.required, ["status", "pick", ...CATEGORIES]);
    for (const category of CATEGORIES)
        assert.deepEqual(schema.properties[category]?.enum, catalogue.filter((asset) => asset.category === category).map((asset) => asset.asset_id));
    assert.doesNotMatch(JSON.stringify(round), new RegExp(`category|${CATEGORIES.join("|")}`));
    assert.deepEqual(round.options.map((option) => option.asset_id).sort(), selected.toSorted());
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM rounds").get()?.n, 0);
    const row = db.raw.prepare("SELECT ai_pick, fallback, asset_ids, categories, model, prompt_version, cost_usd FROM rounds WHERE human_pick = ?");
    assert.equal((await save(db, { receipt: await receipt(db, round.token, best) }, SECRET)).status, HTTP.HTTP_STATUS_OK);
    const order = [best, ...CATEGORIES.filter((c) => c !== "angry").map((c) => byCategory[c])];
    assert.deepEqual({ ...row.get(best) }, {
        ai_pick: best, fallback: null, asset_ids: JSON.stringify(order), categories: JSON.stringify(order.map((id) => categoryOf.get(id))),
        model: CONFIG.MODEL, prompt_version: CONFIG.PROMPT_VERSION, cost_usd: 0.000734,
    });
    const timeout = haiku({ messages: { create: async (_request, { signal }) => signal.throwIfAborted() } });
    const stub = (value: object) => haiku({ messages: { create: async () => output(value) } });
    for (const [reason, pick] of [
        ["blocked", stub({ ...answer, status: "BLOCKED" })], ["blocked", haiku({ messages: { create: async () => ({ stop_reason: "refusal", usage, content: [] }) } })], ["timeout", timeout],
        ["invalid", stub({ ...answer, pick: "surprise" })], ["invalid", stub({ ...answer, sad: byCategory.happy })], ["invalid", stub({ ...answer, happy: crypto.randomUUID() })],
    ] as const) {
        const timer = reason === "timeout" ? t.mock.method(AbortSignal, "timeout", (ms: number) => {
            assert.equal(ms, CONFIG.TIMEOUT_MS);
            return AbortSignal.abort();
        }) : null;
        const { token, options } = await createRound(pick, input, SECRET, Date.now(), catalogue);
        timer?.mock.restore();
        assert.deepEqual(options.map((option) => categoryOf.get(option.asset_id)).sort(), [...CATEGORIES].sort());
        await save(db, { receipt: await receipt(db, token, "none") }, SECRET);
        const stored = db.raw.prepare("SELECT fallback, ai_pick FROM rounds ORDER BY rowid DESC").get();
        assert.deepEqual([stored?.fallback, stored?.ai_pick], [reason, null]);
    }
});

test("the catalogue labels every record with one hidden emotion category", () => {
    const bundled = JSON.parse(readFileSync("catalogue/catalogue.json", "utf8")) as Asset[];
    assert.ok(bundled.every((asset) => (CATEGORIES as readonly string[]).includes(asset.category)));
    assert.deepEqual(checkCatalogue(bundled), bundled);
    const unlabelled: Partial<Asset> = { ...fixture };
    delete unlabelled.category;
    for (const broken of [unlabelled, { ...fixture, category: "surprise" }])
        assert.throws(() => checkCatalogue([broken as Asset, ...catalogue.slice(1)], ["raw.githubusercontent.com"]), /invalid catalogue record/);
    assert.throws(() => checkCatalogue(catalogue.filter((asset) => asset.category !== "angry"), ["raw.githubusercontent.com"]), /catalogue_too_small/);
});

test("statistics come from one read at the reveal and each round is written once", async (t) => {
    const db = d1(t);
    const insert = db.raw.prepare("INSERT INTO rounds (token, mode, asset_ids, display_order, ai_pick, fallback, model, prompt_version, human_pick, atypical, created_at, expires_at) VALUES (?, 'intent', '[]', '[]', ?, NULL, 'm', 'p', ?, ?, 0, 0)");
    const [a, b] = selected as [string, string];
    const seed: [string | null, string, string | null, number][] = [
        [a, a, "yes", 12], [a, b, "yes", 9], [a, "none", "yes", 3], [null, b, "yes", 2],
        [a, a, "no", 30], [a, b, "no", 10],
        [a, b, "unknown", 5], [a, a, null, 4],
    ];
    for (const [ai, human, atypical, count] of seed) for (let i = 0; i < count; i++) insert.run(crypto.randomUUID(), ai, human, atypical);
    const rows = seed.flatMap(([ai, human, atypical, count]) => Array.from({ length: count }, () => ({ ai, human, atypical })));
    const pct = (part: number, whole: number) => (whole < CONFIG.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole));
    const eligible = (r: (typeof rows)[number]) => r.ai !== null && r.human !== "none";
    const differ = (group: typeof rows) => pct(group.filter((r) => eligible(r) && r.human !== r.ai).length, group.filter(eligible).length);
    const votes = rows.filter((r) => r.atypical !== null);
    const answers = Object.fromEntries(CONFIG.ATYPICAL.map((answer) => [answer, rows.filter((r) => r.atypical === answer)]));
    const expected = {
        rounds: rows.length,
        votes: votes.length,
        answers: Object.fromEntries(CONFIG.ATYPICAL.map((answer) => [answer, pct(answers[answer]!.length, votes.length)])),
        different: differ(rows),
        differentBy: Object.fromEntries(CONFIG.ATYPICAL.map((answer) => [answer, differ(answers[answer]!)])),
    };
    assert.equal(expected.differentBy.unknown, null);
    assert.notEqual(expected.differentBy.yes, null);
    const env = { MEME_DB: db, ANTHROPIC_API_KEY: SECRET, RL_ROUNDS: limited } as unknown as Env;
    const { token } = await createRound(async () => selected, input, SECRET, Date.now(), catalogue);
    const queries = t.mock.method(db, "prepare");
    const reveal = await api(new Request(origin + ROUTES.choices, { method: "POST", body: JSON.stringify({ token, asset_id: b }) }), env, catalogue);
    const { receipt: sealed, ...revealed } = (await reveal.json()) as { receipt: string };
    assert.deepEqual([reveal.status, revealed, queries.mock.callCount()], [HTTP.HTTP_STATUS_OK, { ai_pick: a, match: false, stats: expected }, 1]);
    for (const atypical of ["yes", "no"]) {
        const saved = await api(new Request(origin + ROUTES.answers, { method: "POST", body: JSON.stringify({ receipt: sealed, atypical }) }), env, catalogue);
        assert.equal(saved.status, HTTP.HTTP_STATUS_OK);
    }
    assert.equal(queries.mock.callCount(), 3);
    const after = await stats(db);
    assert.deepEqual([after.rounds, after.votes], [expected.rounds + 1, expected.votes + 1]);
    assert.deepEqual({ ...db.raw.prepare("SELECT n FROM stats WHERE atypical = 'yes'").get() }, { n: 27 });
    assert.deepEqual(await stats(d1(t)), { rounds: 0, votes: 0, answers: { yes: null, no: null, unknown: null }, different: null, differentBy: { yes: null, no: null, unknown: null } });
});

test("reveals and saves accept only a sealed, shown pick and reject stale or forged rounds", async (t) => {
    const db = d1(t);
    const now = Date.now();
    const { token, options } = await createRound(async () => "BLOCKED", input, SECRET, now, catalogue);
    const [pick] = options;
    assert.ok(pick);
    const { receipt: sealed, ...revealed } = (await choose(db, { token, asset_id: pick.asset_id }, SECRET, now)).body as { receipt: string };
    assert.deepEqual(revealed, { ai_pick: "random", match: false, stats: await stats(db) });
    assert.notEqual(sealed, token);
    assert.equal((await choose(db, { token, asset_id: "none" }, SECRET, now + CONFIG.ROUND_TTL_MS)).status, HTTP.HTTP_STATUS_GONE);
    assert.equal((await choose(db, { token, asset_id: "none" }, crypto.randomUUID(), now)).status, HTTP.HTTP_STATUS_GONE);
    assert.equal((await choose(db, { token: `${token}x`, asset_id: "none" }, SECRET, now)).status, HTTP.HTTP_STATUS_GONE);
    const unseen = ids.find((id) => !options.some(({ asset_id }) => asset_id === id));
    assert.ok(unseen);
    assert.equal((await choose(db, { token, asset_id: unseen }, SECRET, now)).status, HTTP.HTTP_STATUS_BAD_REQUEST);
    for (const body of [{ receipt: token }, { receipt: sealed, atypical: unseen }, { receipt: crypto.randomUUID() }, { token, asset_id: pick.asset_id }])
        assert.equal((await save(db, body, SECRET)).status, HTTP.HTTP_STATUS_BAD_REQUEST);
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM rounds").get()?.n, 0);
    const [, , unknown] = CONFIG.ATYPICAL;
    await save(db, { receipt: sealed, atypical: unknown }, SECRET);
    assert.deepEqual({ ...db.raw.prepare("SELECT human_pick, atypical, ai_pick FROM rounds").get() }, { human_pick: pick.asset_id, atypical: unknown, ai_pick: null });
});

test("round requests validate, localize, and bound body reads after rate limiting", async () => {
    const { text } = input;
    const example = examples(DEFAULT_LANGUAGE).find(({ mode }) => mode === intent)!;
    assert.deepEqual(parseInput({ mode: intent, text: `  ${text}  ` }), input);
    assert.deepEqual(parseInput({ mode: intent, example_id: example.id }),
        { mode: intent, text: example.text, reaction: example.reaction ?? null, example_id: example.id });
    for (const [body, field] of [
        [{ mode: intent, text: "" }, "text"],
        [{ mode: intent, text: text.charAt(0).repeat(CONFIG.TEXT_MAX + 1) }, "text"],
        [{ mode: reply, text, reaction: text.charAt(0).repeat(CONFIG.REACTION_MAX + 1) }, "reaction"],
        [{ mode: intent, text, reaction: text }, "form"], [{ mode: fixture.asset_id, text }, "form"],
        [{ mode: intent, example_id: example.id, text }, "form"], [{ mode: reply, example_id: example.id }, "form"],
    ] as const) assert.equal((parseInput(body) as { field: string }).field, field);
    const url = origin + ROUTES.rounds;
    const post = (body: BodyInit, headers?: HeadersInit) => new Request(url, { method: "POST", body, headers, ...{ duplex: "half" } });
    const binding = (success: boolean) => ({ RL_ROUNDS: { limit: async () => ({ success }) } }) as unknown as Env;
    const [en, pl] = LANGUAGES;
    for (const [accept, language] of [[undefined, DEFAULT_LANGUAGE], [`${pl}-${pl.toUpperCase()}`, pl], [`${en},${pl};q=0.8`, en]] as const) {
        const response = await api(post("{", accept ? { "accept-language": accept } : undefined), binding(true), catalogue);
        assert.deepEqual([response.status, response.headers.get("content-language"), await response.json()],
            [HTTP.HTTP_STATUS_BAD_REQUEST, language, { error: COPY[language].errors.invalid }]);
    }
    const encoder = new TextEncoder();
    let pulls = 0;
    const stream = (...chunks: Uint8Array[]) => new ReadableStream<Uint8Array>({ pull(controller) {
        const chunk = chunks[pulls++];
        if (chunk) controller.enqueue(chunk);
        else controller.close();
    } }, { highWaterMark: 0 });
    assert.equal((await api(new Request(url), binding(false), catalogue)).status, HTTP.HTTP_STATUS_METHOD_NOT_ALLOWED);
    const keys: string[] = [];
    const keyed = { RL_ROUNDS: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) } } as unknown as Env;
    for (const ip of ["2001:db8:1:2:3:4:5:6", "2001:DB8:1:2::9", "203.0.113.7", "::ffff:198.51.100.1"]) await api(post("{", { "cf-connecting-ip": ip }), keyed, catalogue);
    assert.deepEqual(keys, ["2001:0db8:0001:0002", "2001:0db8:0001:0002", "203.0.113.7", "::ffff:198.51.100.1"]);
    assert.equal((await api(post("{", { "content-length": String(CONFIG.BODY_MAX + 1) }), binding(false), catalogue)).status, HTTP.HTTP_STATUS_PAYLOAD_TOO_LARGE);
    assert.equal((await api(post(stream(encoder.encode("{"))), binding(false), catalogue)).status, HTTP.HTTP_STATUS_TOO_MANY_REQUESTS);
    assert.equal(pulls, 0);
    const multibyte = examples(pl).flatMap(({ text }) => Array.from(text)).find((char) => encoder.encode(char).length > 1)!;
    const oversized = encoder.encode(multibyte.repeat(Math.floor(CONFIG.BODY_MAX / encoder.encode(multibyte).length) + 1));
    const midpoint = Math.floor(oversized.length / 2);
    const chunks = [oversized.subarray(0, midpoint), oversized.subarray(midpoint)];
    assert.equal((await api(post(stream(...chunks, encoder.encode(text))), binding(true), catalogue)).status, HTTP.HTTP_STATUS_PAYLOAD_TOO_LARGE);
    assert.equal(pulls, chunks.length);
});

test("media streams the catalogue image from its source and rejects unknown or wrong-extension keys", async (t) => {
    const { asset_id, mime, image_url } = fixture;
    const suffix = ext(mime);
    const bytes = readFileSync(`fixtures/images/${asset_id}.${suffix}`);
    const fetched = t.mock.method(globalThis, "fetch", async () => new Response(bytes, { headers: { "content-type": "image/x-upstream" } }));
    const get = (key: string) => api(new Request(origin + ROUTES.media + key), {} as Env, catalogue);
    for (const key of [`${crypto.randomUUID()}.${suffix}`, `${asset_id}.${suffix === "png" ? "jpg" : "png"}`])
        assert.equal((await get(key)).status, HTTP.HTTP_STATUS_NOT_FOUND);
    const served = await get(`${asset_id}.${suffix}`);
    assert.deepEqual([served.status, served.headers.get("content-type"), served.headers.get("cache-control")],
        [HTTP.HTTP_STATUS_OK, mime, `public, max-age=${CONFIG.MEDIA_MAX_AGE_S}, immutable`]);
    assert.deepEqual([Buffer.from(await served.arrayBuffer()), fetched.mock.calls.map((call) => call.arguments[0])], [bytes, [image_url]]);
});

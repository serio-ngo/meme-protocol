import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { constants as HTTP } from "node:http2";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { api } from "../src/lib/api.ts";
import { CATEGORIES, CONFIG, DEFAULT_LANGUAGE, LANGUAGES, MODES, ROUTES } from "../src/lib/config.ts";
import { checkCatalogue, choose, createRound, ext, haiku, parseInput, request, type Asset, type Input } from "../src/lib/rounds.ts";
import { COPY, examples } from "../src/lib/translations.ts";

const catalogue = checkCatalogue(JSON.parse(readFileSync("fixtures/catalogue.json", "utf8")), ["raw.githubusercontent.com"]) as [Asset, ...Asset[]];
const [fixture] = catalogue;
const ids = catalogue.map((asset) => asset.asset_id);
const categoryOf = new Map(catalogue.map((asset) => [asset.asset_id, asset.category]));
const selected = CATEGORIES.map((category) => catalogue.find((asset) => asset.category === category)!.asset_id);
const sameCategory = catalogue.filter((asset) => asset.category === fixture.category).slice(0, CONFIG.OPTIONS).map((asset) => asset.asset_id);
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

test("rounds submit the shared catalogue and persist valid picks or a random fallback", async (t) => {
    const db = d1(t);
    const row = db.raw.prepare("SELECT ai_pick, fallback, asset_ids, model, prompt_version FROM rounds WHERE token = ?");
    const usage = { input_tokens: 40, cache_creation_input_tokens: 2_000, cache_read_input_tokens: 30_000, output_tokens: 60 };
    const output = (status: string, ids: string[]) => ({ usage, content: [{ type: "text", text: JSON.stringify({ status, ids }) }] });
    const calls: ReturnType<typeof request>[] = [];
    const round = await createRound(db, haiku({ messages: { create: async (sent) => (calls.push(sent), output("OK", selected)) } }), input, Date.now(), catalogue);
    assert.equal(calls.length, 1);
    const [sent] = calls;
    assert.ok(Array.isArray(sent?.system));
    const block = sent.system[1];
    assert.deepEqual(block?.text.split("\n").slice(1).map((line) => JSON.parse(line).id).sort(), ids.toSorted());
    assert.deepEqual(block?.cache_control, { type: "ephemeral" });
    assert.doesNotMatch(String(sent.messages[0]?.content), /\{/);
    const schema = sent.output_config?.format?.schema as { properties: { ids: { items: { enum: string[] } } } };
    assert.deepEqual(schema.properties.ids.items.enum.toSorted(), ids.toSorted());
    assert.deepEqual({ ...row.get(round.token) }, {
        ai_pick: selected[0], fallback: null, asset_ids: JSON.stringify(selected), model: CONFIG.MODEL, prompt_version: CONFIG.PROMPT_VERSION,
    });
    assert.deepEqual(block?.text.split("\n").slice(1).map((line) => JSON.parse(line).category), catalogue.map((asset) => asset.category));
    assert.doesNotMatch(JSON.stringify(round), new RegExp(`category|${CATEGORIES.join("|")}`));
    assert.deepEqual(round.options.map((option) => option.asset_id).sort(), selected.toSorted());
    const metered = db.raw.prepare("SELECT cost_usd, latency_ms FROM rounds WHERE token = ?");
    const spent = (token: string) => Number(Number(metered.get(token)?.cost_usd).toFixed(9));
    assert.deepEqual([spent(round.token), typeof metered.get(round.token)?.latency_ms], [0.000584, "number"]);
    const timeout = haiku({ messages: { create: async (_request, { signal }) => signal.throwIfAborted() } });
    const stub = (status: string, ids: string[]) => haiku({ messages: { create: async () => output(status, ids) } });
    for (const [reason, pick] of [
        ["blocked", stub("BLOCKED", [])], ["blocked", haiku({ messages: { create: async () => ({ stop_reason: "refusal", usage, content: [] }) } })], ["timeout", timeout], ["invalid", stub("OK", selected.slice(1))],
        ["invalid", stub("OK", selected.map(() => fixture.asset_id))], ["invalid", stub("OK", selected.map(() => crypto.randomUUID()))],
        ["invalid", stub("OK", sameCategory)],
    ] as const) {
        const timer = reason === "timeout" ? t.mock.method(AbortSignal, "timeout", (ms: number) => {
            assert.equal(ms, CONFIG.TIMEOUT_MS);
            return AbortSignal.abort();
        }) : null;
        const { token, options } = await createRound(db, pick, input, Date.now(), catalogue);
        timer?.mock.restore();
        const shown = new Set(options.map((option) => option.asset_id));
        assert.deepEqual([options.length, shown.size], [CONFIG.OPTIONS, CONFIG.OPTIONS]);
        assert.ok([...shown].every((id) => ids.includes(id)));
        assert.deepEqual(options.map((option) => categoryOf.get(option.asset_id)).sort(), [...CATEGORIES].sort());
        const { fallback, ai_pick } = row.get(token) ?? {};
        assert.deepEqual([fallback, ai_pick, spent(token)], [reason, null, reason === "timeout" ? CONFIG.UNMETERED_COST_USD : 0.000584]);
    }
    const now = Date.now();
    db.raw.prepare("UPDATE rounds SET cost_usd = 0, created_at = ?").run(now);
    db.raw.prepare("UPDATE rounds SET cost_usd = ? WHERE token = ?").run(CONFIG.DAILY_BUDGET_USD, round.token);
    let picked = 0;
    const counted = async () => (picked++, selected);
    const capped = await createRound(db, counted, input, now, catalogue);
    assert.deepEqual([picked, { ...row.get(capped.token) }.fallback], [0, "budget"]);
    const tomorrow = await createRound(db, counted, input, now + CONFIG.BUDGET_WINDOW_MS, catalogue);
    assert.deepEqual([picked, { ...row.get(tomorrow.token) }.fallback], [1, null]);
});

test("the catalogue labels every record with one hidden emotion category and rounds store them", async (t) => {
    const bundled = JSON.parse(readFileSync("catalogue/catalogue.json", "utf8")) as Asset[];
    assert.ok(bundled.every((asset) => (CATEGORIES as readonly string[]).includes(asset.category)));
    assert.deepEqual(checkCatalogue(bundled), bundled);
    const unlabelled: Partial<Asset> = { ...fixture };
    delete unlabelled.category;
    for (const broken of [unlabelled, { ...fixture, category: "surprise" }])
        assert.throws(() => checkCatalogue([broken as Asset, ...catalogue.slice(1)], ["raw.githubusercontent.com"]), /invalid catalogue record/);
    assert.throws(() => checkCatalogue(catalogue.filter((asset) => asset.category !== "angry"), ["raw.githubusercontent.com"]), /catalogue_too_small/);
    const db = d1(t);
    const { token } = await createRound(db, async () => "BLOCKED", input, Date.now(), catalogue);
    const stored = db.raw.prepare("SELECT asset_ids, categories FROM rounds WHERE token = ?").get(token)!;
    const shown = JSON.parse(String(stored.asset_ids)) as string[];
    assert.deepEqual(JSON.parse(String(stored.categories)), shown.map((id) => categoryOf.get(id)));
    assert.deepEqual(new Set(JSON.parse(String(stored.categories))), new Set(CATEGORIES));
});

test("statistics aggregate rounds, votes and differences from AI with a minimum group size", async (t) => {
    const db = d1(t);
    const insert = db.raw.prepare("INSERT INTO rounds (token, mode, asset_ids, display_order, ai_pick, fallback, model, prompt_version, human_pick, atypical, created_at, expires_at) VALUES (?, 'intent', '[]', '[]', ?, NULL, 'm', 'p', ?, ?, 0, 0)");
    const [a, b] = selected as [string, string];
    const seed: [string | null, string | null, string | null, number][] = [
        [a, a, "yes", 12], [a, b, "yes", 9], [a, "none", "yes", 3], [null, b, "yes", 2],
        [a, a, "no", 30], [a, b, "no", 10],
        [a, b, "unknown", 5], [a, null, null, 7], [a, a, null, 4],
    ];
    for (const [ai, human, atypical, count] of seed) for (let i = 0; i < count; i++) insert.run(crypto.randomUUID(), ai, human, atypical);
    const rows = seed.flatMap(([ai, human, atypical, count]) => Array.from({ length: count }, () => ({ ai, human, atypical })));
    const pct = (part: number, whole: number) => (whole < CONFIG.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole));
    const eligible = (r: (typeof rows)[number]) => r.ai !== null && r.human !== null && r.human !== "none";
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
    const response = await api(new Request(origin + ROUTES.stats), { MEME_DB: db } as unknown as Env, catalogue);
    assert.deepEqual([response.status, response.headers.get("cache-control"), await response.json()],
        [HTTP.HTTP_STATUS_OK, `public, max-age=${CONFIG.STATS_MAX_AGE_S}`, expected]);
    assert.equal((await api(new Request(origin + ROUTES.stats, { method: "POST", body: "{}" }), { MEME_DB: db } as unknown as Env, catalogue)).status, HTTP.HTTP_STATUS_METHOD_NOT_ALLOWED);
    const empty = await (await api(new Request(origin + ROUTES.stats), { MEME_DB: d1(t) } as unknown as Env, catalogue)).json();
    const stored = new Map<string, Response>();
    const cache = { match: async (key: string) => stored.get(key)?.clone(), put: async (key: string, res: Response) => void stored.set(key, res) };
    Object.assign(globalThis, { caches: { default: cache } });
    t.after(() => Reflect.deleteProperty(globalThis, "caches"));
    const reads = t.mock.method(db, "prepare");
    for (const url of [origin + ROUTES.stats, `${origin}${ROUTES.stats}?bust=${crypto.randomUUID()}`])
        assert.deepEqual(await (await api(new Request(url), { MEME_DB: db } as unknown as Env, catalogue)).json(), expected);
    assert.deepEqual([reads.mock.callCount(), [...stored.keys()]], [1, [origin + ROUTES.stats]]);
    assert.deepEqual(empty, { rounds: 0, votes: 0, answers: { yes: null, no: null, unknown: null }, different: null, differentBy: { yes: null, no: null, unknown: null } });
});

test("choices persist the first answer, replay it, and reject stale or invalid choices", async (t) => {
    const db = d1(t);
    const { token, options } = await createRound(db, async () => selected, input, Date.now(), catalogue);
    const [winner, ...conflicts] = await Promise.all(options.map(({ asset_id }) => choose(db, { token, asset_id })));
    const [pick] = options;
    assert.ok(winner && pick);
    const [ai_pick] = selected;
    const accepted = { status: HTTP.HTTP_STATUS_OK, body: { human_pick: pick.asset_id, ai_pick, match: pick.asset_id === ai_pick } };
    assert.deepEqual(winner, accepted);
    for (const { status, body } of conflicts)
        assert.deepEqual({ status, body }, { status: HTTP.HTTP_STATUS_CONFLICT, body: { ...accepted.body, error: COPY[DEFAULT_LANGUAGE].errors.conflict } });
    const [atypical, , unknown] = CONFIG.ATYPICAL;
    assert.deepEqual(await choose(db, { token, asset_id: pick.asset_id, atypical }), accepted);
    assert.equal((await choose(db, { token, asset_id: "none" })).status, HTTP.HTTP_STATUS_CONFLICT);
    assert.equal(db.raw.prepare("SELECT atypical FROM rounds WHERE token = ?").get(token)?.atypical, atypical);
    const now = Date.now();
    const fallback = await createRound(db, async () => "BLOCKED", input, now, catalogue);
    const none = { token: fallback.token, asset_id: "none" };
    assert.equal((await choose(db, none, now + CONFIG.ROUND_TTL_MS)).status, HTTP.HTTP_STATUS_GONE);
    assert.equal((await choose(db, { ...none, token: crypto.randomUUID() }, now)).status, HTTP.HTTP_STATUS_GONE);
    const unseen = ids.find((id) => !fallback.options.some(({ asset_id }) => asset_id === id));
    assert.ok(unseen);
    assert.equal((await choose(db, { ...none, asset_id: unseen }, now)).status, HTTP.HTTP_STATUS_BAD_REQUEST);
    assert.equal((await choose(db, { ...none, atypical: unseen }, now)).status, HTTP.HTTP_STATUS_BAD_REQUEST);
    assert.deepEqual((await choose(db, { ...none, atypical: unknown }, now)).body, { human_pick: "none", ai_pick: "random", match: false });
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

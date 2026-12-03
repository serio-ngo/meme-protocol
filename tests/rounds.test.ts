import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { constants as HTTP } from "node:http2";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";
import { api } from "../src/lib/api.ts";
import { CONFIG, DEFAULT_LANGUAGE, LANGUAGES, MODES, ROUTES } from "../src/lib/config.ts";
import { choose, createRound, ext, haiku, parseInput, request, type Asset, type Input } from "../src/lib/rounds.ts";
import { COPY, examples } from "../src/lib/translations.ts";

const catalogue = JSON.parse(readFileSync("fixtures/catalogue.json", "utf8")) as [Asset, ...Asset[]];
const [fixture] = catalogue;
const ids = catalogue.map((asset) => asset.asset_id);
const selected = ids.slice(0, CONFIG.OPTIONS);
const [intent, reply] = MODES;
const input: Input = { mode: intent, text: fixture.meaning, reaction: null, example_id: null };
const origin = new URL(fixture.source_url).origin;

function d1(t: TestContext) {
    const raw = new DatabaseSync(":memory:");
    t.after(() => raw.close());
    raw.exec(readFileSync("migrations/0001_init.sql", "utf8"));
    const keys = Object.keys(fixture) as (keyof Asset)[];
    const insert = raw.prepare(`INSERT INTO assets (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`);
    for (const asset of catalogue) insert.run(...keys.map((key) => key === "keywords" ? JSON.stringify(asset[key]) : asset[key]));
    for (const migration of ["0002_catalogue_schema", "0003_round_cost"]) raw.exec(readFileSync(`migrations/${migration}.sql`, "utf8"));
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
    const round = await createRound(db, haiku({ messages: { create: async (sent) => (calls.push(sent), output("OK", selected)) } }), input);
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
    assert.deepEqual(round.options.map((option) => option.asset_id).sort(), selected.toSorted());
    const metered = db.raw.prepare("SELECT cost_usd, latency_ms FROM rounds WHERE token = ?");
    const spent = (token: string) => Number(Number(metered.get(token)?.cost_usd).toFixed(9));
    assert.deepEqual([spent(round.token), typeof metered.get(round.token)?.latency_ms], [0.000584, "number"]);
    const timeout = haiku({ messages: { create: async (_request, { signal }) => signal.throwIfAborted() } });
    const stub = (status: string, ids: string[]) => haiku({ messages: { create: async () => output(status, ids) } });
    for (const [reason, pick] of [
        ["blocked", stub("BLOCKED", [])], ["blocked", haiku({ messages: { create: async () => ({ stop_reason: "refusal", usage, content: [] }) } })], ["timeout", timeout], ["invalid", stub("OK", selected.slice(1))],
        ["invalid", stub("OK", selected.map(() => fixture.asset_id))], ["invalid", stub("OK", selected.map(() => crypto.randomUUID()))],
    ] as const) {
        const timer = reason === "timeout" ? t.mock.method(AbortSignal, "timeout", (ms: number) => {
            assert.equal(ms, CONFIG.TIMEOUT_MS);
            return AbortSignal.abort();
        }) : null;
        const { token, options } = await createRound(db, pick, input);
        timer?.mock.restore();
        const shown = new Set(options.map((option) => option.asset_id));
        assert.deepEqual([options.length, shown.size], [CONFIG.OPTIONS, CONFIG.OPTIONS]);
        assert.ok([...shown].every((id) => ids.includes(id)));
        const { fallback, ai_pick } = row.get(token) ?? {};
        assert.deepEqual([fallback, ai_pick, spent(token)], [reason, null, reason === "timeout" ? 0 : 0.000584]);
    }
    const now = Date.now();
    db.raw.prepare("UPDATE rounds SET cost_usd = 0, created_at = ?").run(now);
    db.raw.prepare("UPDATE rounds SET cost_usd = ? WHERE token = ?").run(CONFIG.DAILY_BUDGET_USD, round.token);
    let picked = 0;
    const counted = async () => (picked++, selected);
    const capped = await createRound(db, counted, input, now);
    assert.deepEqual([picked, { ...row.get(capped.token) }.fallback], [0, "budget"]);
    const tomorrow = await createRound(db, counted, input, now + CONFIG.BUDGET_WINDOW_MS);
    assert.deepEqual([picked, { ...row.get(tomorrow.token) }.fallback], [1, null]);
    db.raw.prepare("DELETE FROM assets WHERE asset_id NOT IN (SELECT asset_id FROM assets LIMIT ?)").run(CONFIG.OPTIONS - 1);
    let called = false;
    await assert.rejects(createRound(db, async () => { called = true; return selected; }, input), /catalogue_too_small/);
    assert.equal(called, false);
});

test("choices persist the first answer, replay it, and reject stale or invalid choices", async (t) => {
    const db = d1(t);
    const { token, options } = await createRound(db, async () => selected, input);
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
    const fallback = await createRound(db, async () => "BLOCKED", input, now);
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
        const response = await api(post("{", accept ? { "accept-language": accept } : undefined), binding(true));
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
    assert.equal((await api(new Request(url), binding(false))).status, HTTP.HTTP_STATUS_METHOD_NOT_ALLOWED);
    const keys: string[] = [];
    const keyed = { RL_ROUNDS: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) } } as unknown as Env;
    for (const ip of ["2001:db8:1:2:3:4:5:6", "2001:DB8:1:2::9", "203.0.113.7", "::ffff:198.51.100.1"]) await api(post("{", { "cf-connecting-ip": ip }), keyed);
    assert.deepEqual(keys, ["2001:0db8:0001:0002", "2001:0db8:0001:0002", "203.0.113.7", "::ffff:198.51.100.1"]);
    assert.equal((await api(post("{", { "content-length": String(CONFIG.BODY_MAX + 1) }), binding(false))).status, HTTP.HTTP_STATUS_PAYLOAD_TOO_LARGE);
    assert.equal((await api(post(stream(encoder.encode("{"))), binding(false))).status, HTTP.HTTP_STATUS_TOO_MANY_REQUESTS);
    assert.equal(pulls, 0);
    const multibyte = examples(pl).flatMap(({ text }) => Array.from(text)).find((char) => encoder.encode(char).length > 1)!;
    const oversized = encoder.encode(multibyte.repeat(Math.floor(CONFIG.BODY_MAX / encoder.encode(multibyte).length) + 1));
    const midpoint = Math.floor(oversized.length / 2);
    const chunks = [oversized.subarray(0, midpoint), oversized.subarray(midpoint)];
    assert.equal((await api(post(stream(...chunks, encoder.encode(text))), binding(true))).status, HTTP.HTTP_STATUS_PAYLOAD_TOO_LARGE);
    assert.equal(pulls, chunks.length);
});

test("media serves the curated image and rejects orphan or wrong-extension objects", async (t) => {
    const { asset_id, mime } = fixture;
    const suffix = ext(mime);
    const bytes = readFileSync(`fixtures/images/${asset_id}.${suffix}`);
    const object = { body: bytes, httpEtag: JSON.stringify(asset_id), writeHttpMetadata: (headers: Headers) => headers.set("content-type", "text/plain") };
    const env = { MEME_DB: d1(t), MEME_IMAGES: { get: async () => object } } as unknown as Env;
    const get = (key: string) => api(new Request(origin + ROUTES.media + key), env);
    for (const key of [`${crypto.randomUUID()}.${suffix}`, `${asset_id}.${suffix === "png" ? "jpg" : "png"}`])
        assert.equal((await get(key)).status, HTTP.HTTP_STATUS_NOT_FOUND);
    const served = await get(`${asset_id}.${suffix}`);
    assert.deepEqual([served.status, served.headers.get("content-type"), served.headers.get("cache-control")],
        [HTTP.HTTP_STATUS_OK, mime, "no-store"]);
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), bytes);
});

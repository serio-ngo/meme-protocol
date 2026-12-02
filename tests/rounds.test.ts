import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { api } from "../src/lib/api.ts";
import { CONFIG } from "../src/lib/config.ts";
import { choose, createRound, eligible, haiku, parseInput, type Input, type Picker } from "../src/lib/rounds.ts";

const catalogue = JSON.parse(readFileSync("fixtures/catalogue.json", "utf8"));

function d1() {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync("migrations/0001_init.sql", "utf8"));
    const insert = db.prepare("INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const r of catalogue)
        insert.run(r.asset_id, r.family_id, JSON.stringify(r.modes), r.category, JSON.stringify(r.keywords), r.meaning, r.alt, r.source_url, null, r.licence, r.mime, JSON.stringify(r.translations));
    const stmt = (sql: string, args: unknown[]): unknown => ({
        bind: (...a: unknown[]) => stmt(sql, a),
        first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
        run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
    });
    return { prepare: (sql: string) => stmt(sql, []), raw: db } as unknown as D1Database & { raw: DatabaseSync };
}

const input: Input = { mode: "intent", text: "I can't make it today.", reaction: null, example_id: null };
const ids = (catalogue as { asset_id: string }[]).map((r) => r.asset_id);
const first4: Picker = async (_i, assets) => ["fixture-smile-yellow", "fixture-frown-blue", "fixture-wink-green", "fixture-cross-pink"].filter((id) => assets.some((a) => a.asset_id === id));

const reply = (status: string, out: string[]) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ status, ids: out }) }] });

test("Haiku receives every eligible id, exactly once", async () => {
    const db = d1();
    type Sent = { system: { text: string; cache_control?: object }[]; messages: { content: string }[]; output_config: { format: { schema: { properties: { ids: { items: { enum: string[] } } } } } } };
    let sent = null as Sent | null;
    const client = { messages: { create: async (p: unknown) => ((sent = p as typeof sent), reply("OK", ["fixture-smile-yellow", "fixture-frown-blue", "fixture-wink-green", "fixture-cross-pink"])) } };
    const round = await createRound(db, haiku(client), input);
    const serialized = (sent?.system[1]?.text ?? "").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l).id);
    assert.deepEqual(new Set(serialized), new Set(ids));
    assert.equal(serialized.length, ids.length);
    assert.deepEqual(sent?.system[1]?.cache_control, { type: "ephemeral" });
    assert.ok(!sent?.messages[0]?.content.includes("{"));
    assert.deepEqual(new Set(sent?.output_config.format.schema.properties.ids.items.enum), new Set(ids));
    assert.equal(round.options.length, 4);
    const row = db.raw.prepare("SELECT ai_pick, fallback, asset_ids, model, prompt_version FROM rounds").get() as Record<string, string>;
    assert.equal(row.ai_pick, "fixture-smile-yellow");
    assert.equal(row.model, CONFIG.MODEL);
    assert.equal(row.prompt_version, CONFIG.PROMPT_VERSION);
    assert.equal(row.fallback, null);
    assert.deepEqual(new Set(round.options.map((o) => o.asset_id)), new Set(JSON.parse(row.asset_ids as string)));
});

test("BLOCKED returns a random set from four families", async () => {
    const db = d1();
    const client = { messages: { create: async () => reply("BLOCKED", []) } };
    const round = await createRound(db, haiku(client), input);
    const row = db.raw.prepare("SELECT ai_pick, fallback FROM rounds").get() as Record<string, string | null>;
    assert.equal(row.fallback, "blocked");
    assert.equal(row.ai_pick, null);
    const assets = await eligible(db, "intent");
    const fam = new Set(round.options.map((o) => assets.find((a) => a.asset_id === o.asset_id)?.family_id));
    assert.equal(fam.size, 4);
});

test("timeout falls back to a random set", async () => {
    const db = d1();
    const client = {
        messages: {
            create: (_p: unknown, { signal }: { signal: AbortSignal }) =>
                new Promise((_ok, fail) => {
                    const alive = setTimeout(() => {}, 5_000);
                    signal.addEventListener("abort", () => (clearTimeout(alive), fail(new Error("aborted"))));
                }),
        },
    };
    const started = Date.now();
    const round = await createRound(db, haiku(client, 50), input);
    assert.ok(Date.now() - started < 2_000);
    assert.equal(round.options.length, 4);
    assert.equal((db.raw.prepare("SELECT fallback FROM rounds").get() as { fallback: string }).fallback, "timeout");
});

test("invalid model output falls back: short, duplicate family, unknown id", async () => {
    for (const out of [["fixture-smile-yellow"], ["fixture-smile-yellow", "fixture-smile-yellow", "fixture-frown-blue", "fixture-wink-green"], ["x", "y", "z", "w"]]) {
        const db = d1();
        await createRound(db, haiku({ messages: { create: async () => reply("OK", out) } }), input);
        assert.equal((db.raw.prepare("SELECT fallback FROM rounds").get() as { fallback: string }).fallback, "invalid");
    }
});

test("choice: first answer wins, identical retry replays, conflict 409, atypical stored", async () => {
    const db = d1();
    const { token, options } = await createRound(db, first4, input);
    const pick = options[0]?.asset_id as string;
    const first = await choose(db, { token, asset_id: pick });
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { human_pick: pick, ai_pick: "fixture-smile-yellow", match: pick === "fixture-smile-yellow" });
    assert.deepEqual(await choose(db, { token, asset_id: pick, atypical: "yes" }), first);
    const other = options[1]?.asset_id as string;
    const conflict = await choose(db, { token, asset_id: other });
    assert.equal(conflict.status, 409);
    assert.equal((conflict.body as { human_pick: string }).human_pick, pick);
    assert.equal((await choose(db, { token, asset_id: "none" })).status, 409);
    assert.equal((db.raw.prepare("SELECT atypical FROM rounds").get() as { atypical: string }).atypical, "yes");
});

test("choice: of several different answers only the first is accepted", async () => {
    const db = d1();
    const { token, options } = await createRound(db, first4, input);
    const results = await Promise.all(options.map((o) => choose(db, { token, asset_id: o.asset_id })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409]);
});

test("choice: expired and unknown rounds return 410, foreign asset 400, fallback reveals random", async () => {
    const db = d1();
    const now = Date.now();
    const { token } = await createRound(db, async () => "BLOCKED", input, now);
    assert.equal((await choose(db, { token, asset_id: "none" }, now + CONFIG.ROUND_TTL_MS)).status, 410);
    assert.equal((await choose(db, { token: "missing", asset_id: "none" })).status, 410);
    assert.equal((await choose(db, { token, asset_id: "not-shown" }, now)).status, 400);
    assert.equal((await choose(db, { token, asset_id: "none", atypical: "maybe" }, now)).status, 400);
    assert.deepEqual((await choose(db, { token, asset_id: "none", atypical: "unknown" }, now)).body, { human_pick: "none", ai_pick: "random", match: false });
});

test("fewer than four families fails before calling the model", async () => {
    const db = d1();
    db.raw.exec("DELETE FROM assets WHERE asset_id NOT IN ('fixture-smile-blue', 'fixture-frown-blue', 'fixture-wink-blue')");
    let called = false;
    await assert.rejects(createRound(db, async () => ((called = true), "BLOCKED"), input), /catalogue_too_small/);
    assert.equal(called, false);
});

test("input validation", () => {
    assert.deepEqual(parseInput({ mode: "intent", text: "  hej  " }), { mode: "intent", text: "hej", reaction: null, example_id: null });
    assert.equal((parseInput({ mode: "intent", text: "" }) as { field: string }).field, "text");
    assert.equal((parseInput({ mode: "intent", text: "a".repeat(1001) }) as { field: string }).field, "text");
    assert.equal((parseInput({ mode: "reply", text: "a", reaction: "b".repeat(251) }) as { field: string }).field, "reaction");
    assert.ok("error" in parseInput({ mode: "intent", text: "a", reaction: "b" }));
    assert.ok("error" in parseInput({ mode: "other", text: "a" }));
    assert.ok("error" in parseInput({ mode: "intent", example_id: "done-early", text: "a" }));
    assert.ok("error" in parseInput({ mode: "reply", example_id: "done-early" }));
    assert.equal((parseInput({ mode: "intent", example_id: "done-early" }) as Input).example_id, "done-early");
});

test("malformed round requests use the preferred language and default to English", async () => {
    const errors = await Promise.all([null, "pl-PL", "en-US,pl;q=0.8"].map(async (language) => {
        const request = new Request("https://example.test/api/rounds", {
            method: "POST",
            body: "{",
            headers: language ? { "accept-language": language } : undefined,
        });
        const response = await api(request, {} as Env);
        assert.equal(response.status, 400);
        return (await response.json() as { error: string }).error;
    }));
    assert.equal(errors[0], "Invalid request.");
    assert.notEqual(errors[1], errors[0]);
    assert.equal(errors[2], errors[0]);
});

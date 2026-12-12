import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test } from "node:test";
import { gzipSync, inflateSync } from "node:zlib";
import { api } from "../src/lib/api.ts";
import { ASCII_MIX, asciiOn, CONFIG } from "../src/lib/config.ts";
import { tilesFrom } from "../src/lib/mix.ts";
import { choose, createMix, type Input } from "../src/lib/rounds.ts";
import { mixer, SLOTS } from "../src/lib/selection.ts";

const SECRET = "test-secret";
const SIDE = ASCII_MIX.tile;
const MEMES = Object.keys(ASCII_MIX.memes);
const input: Input = {
    mode: "intent",
    text: "dopiero co skończył się piątek a już poniedziałek",
    example_id: null,
    emotion: null,
    media: "ascii",
    exclude: [],
    sets: ["balanced"],
    language: "pl",
};
const shade = (id: string) => (MEMES.indexOf(id) * 9) % 256;
const tiles = async (ids: string[]) =>
    new Map(ids.map((id) => [id, new Uint8Array(SIDE * SIDE).fill(shade(id))]));
const good = [
    { layout: "1x2", memes: ["pepe-cry", "chad"], mode: "glow", caption: "PIĄTEK\nPONIEDZIAŁEK" },
    { layout: "2x1", memes: ["feels-good-man", "cry-wojak"], mode: "invert", caption: "WEEKEND" },
    { layout: "1x1", memes: ["tired-wojak"], mode: "invert", caption: "ZNOWU?" },
    { layout: "1x1", memes: ["morpheus"], mode: "glow", caption: "TO BYŁ SEN" },
];
const answer = (plans: unknown[], status = "OK") =>
    JSON.stringify({ status, ...Object.fromEntries(SLOTS.map((s, i) => [s, plans[i]])) });
const client = (text: string) => {
    const sent: Record<string, unknown>[] = [];
    return {
        sent,
        mix: mixer({
            messages: {
                create: async (p) => {
                    sent.push(p as unknown as Record<string, unknown>);
                    return {
                        usage: { input_tokens: 9, output_tokens: 9 },
                        content: [{ type: "text", text }],
                    };
                },
            },
        }),
    };
};
const run = async (text: string, own: Partial<Input> = {}) => {
    const { mix, sent } = client(text);
    const out = [];
    for await (const line of createMix(mix, { ...input, ...own }, SECRET, tiles)) out.push(line);
    return { out, sent };
};
function decode(url: string) {
    const bytes = Buffer.from(url.replace(/^data:image\/png;base64,/, ""), "base64");
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    const parts: Buffer[] = [];
    for (let at = 8; at < bytes.length;) {
        const size = bytes.readUInt32BE(at);
        if (bytes.toString("latin1", at + 4, at + 8) === "IDAT")
            parts.push(bytes.subarray(at + 8, at + 8 + size));
        at += size + 12;
    }
    const raw = inflateSync(Buffer.concat(parts));
    const at = (x: number, y: number) => raw[y * (width + 1) + 1 + x]!;
    return { width, height, depth: bytes[24], colour: bytes[25], at };
}

test("#207 AC1 one Haiku call gives four square-tile mixes of 1×1, 1×2 and 2×1 with their captions and glow modes", async () => {
    const { out, sent } = await run(answer(good));
    assert.equal(sent.length, 1);
    assert.equal(out.length, 1);
    const [line] = out;
    assert.equal(line!.random, false);
    assert.equal(line!.options.length, CONFIG.OPTIONS);
    const body = JSON.stringify(sent[0]);
    assert.match(body, /Language: Polski/);
    assert.match(body, /‹?<message>dopiero co skończył się piątek/);
    for (const id of MEMES) assert.ok(body.includes(id), id);
    for (const plan of good) {
        const o = line!.options.find((x) => x.caption === plan.caption)!;
        assert.ok(o, plan.caption);
        assert.equal(o.mime, "image/png");
        assert.equal(o.version, ASCII_MIX.modes[plan.mode as "glow"]);
        const png = decode(o.url);
        const [cols, rows] = ASCII_MIX.layouts[plan.layout as "1x1"];
        assert.deepEqual(
            [png.width, png.height, png.depth, png.colour],
            [SIDE, (SIDE * rows) / cols, 8, 0],
        );
        const [a, b = a] = plan.memes as [string, string?];
        assert.equal(png.at(1, 1), shade(a));
        assert.equal(png.at(png.width - 2, png.height - 2), shade(b!));
    }
});

test("#207 AC2 an invalid plan or caption, or a blocked message, gives the fixed preset mixes; nothing is salvaged", async () => {
    const wrong = [
        answer(good.map((p, i) => (i === 1 ? { ...p, caption: "OK 😀" } : p))),
        answer(good.map((p, i) => (i === 0 ? { ...p, memes: ["pepe-cry"] } : p))),
        answer(good.map((p, i) => (i === 2 ? { ...p, memes: ["nope"] } : p))),
        answer(good.map((p) => ({ ...p, layout: "1x1", memes: [p.memes[0]] }))),
        answer(good.map((p, i) => (i === 3 ? { ...p, caption: "X".repeat(41) } : p))),
        answer(good, "BLOCKED"),
        "not json",
    ];
    for (const text of wrong) {
        const { out } = await run(text, { language: "en" });
        const [line] = out;
        assert.equal(line!.random, true, text);
        const captions = line!.options.map((o) => o.caption).sort();
        assert.deepEqual(captions, [...ASCII_MIX.presetCaptions.en].sort(), text);
        for (const o of line!.options) assert.ok(o.url.startsWith("data:image/png;base64,"));
    }
});

test("#207 AC1 a picked mix is stored with media_kind ascii and its mix ID", async (t) => {
    const raw = new DatabaseSync(":memory:");
    t.after(() => raw.close());
    for (const file of readdirSync("migrations").sort())
        raw.exec(readFileSync(`migrations/${file}`, "utf8"));
    const prepare = (sql: string, args: SQLInputValue[] = []): unknown => ({
        bind: (...values: SQLInputValue[]) => prepare(sql, values),
        first: async () => raw.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: raw.prepare(sql).all(...args) }),
    });
    const db = { prepare } as unknown as D1Database;
    const { out } = await run(answer(good));
    const picked = out[0]!.options[2]!;
    const res = await choose(db, { token: out[0]!.token, asset_id: picked.asset_id }, SECRET);
    assert.equal(res.status, 200);
    assert.deepEqual(
        raw
            .prepare("SELECT media_kind, human_pick FROM rounds")
            .all()
            .map((r) => ({ ...r })),
        [{ media_kind: "ascii", human_pick: picked.asset_id }],
    );
});

test("#207 AC4 the mix runs on local and preview hosts and never on the production host", async () => {
    assert.equal(asciiOn("meme.serio.org.pl"), false);
    assert.equal(asciiOn("www.meme.serio.org.pl"), false);
    assert.equal(asciiOn("127.0.0.1"), true);
    assert.equal(asciiOn("localhost"), true);
    assert.equal(asciiOn("meme.example.com"), false);
    assert.equal(asciiOn("meme-protocol-204-ascii-memes-meme-protocol.serio.workers.dev"), true);
    const rows = new Map(
        MEMES.map((id) => [id, gzipSync(new Uint8Array(SIDE * SIDE).fill(shade(id)))]),
    );
    const env = {
        ANTHROPIC_API_KEY: "",
        RL_ROUNDS: { limit: async () => ({ success: true }) },
        ASCII_DB: {
            prepare: () => ({
                bind: (...ids: string[]) => ({
                    all: async () => ({ results: ids.map((id) => ({ id, gray: rows.get(id) })) }),
                }),
            }),
        },
    } as unknown as Env;
    const ask = (host: string) =>
        api(
            new Request(`https://${host}/api/rounds`, {
                method: "POST",
                body: JSON.stringify({ mode: "intent", text: "hej", media: "ascii" }),
            }),
            env,
        );
    assert.equal((await ask("meme.serio.org.pl")).status, 400);
    const res = await ask("localhost");
    assert.equal(res.status, 200);
    const lines = (await res.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.deepEqual(
        lines[0].options.map((o: { caption: string }) => o.caption).sort(),
        [...ASCII_MIX.presetCaptions.pl].sort(),
    );
    const loaded = await tilesFrom(env.ASCII_DB)(["chad", "morpheus"]);
    assert.equal(loaded.get("chad")![0], shade("chad"));
});

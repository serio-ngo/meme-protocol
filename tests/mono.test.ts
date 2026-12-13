import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { api } from "../src/lib/api.ts";
import { ASCII_MEMES, CONFIG, PICKS, PRESETS, SETS, type SetType } from "../src/lib/config.ts";
import {
    byMedia,
    catalogue,
    createRounds,
    picker,
    type Input,
    type Option,
} from "../src/lib/rounds.ts";
import { pool, SLOTS } from "../src/lib/selection.ts";

const SECRET = "test-secret";
const mono = byMedia(catalogue, "ascii");
const read = (file: string) =>
    (JSON.parse(readFileSync(file, "utf8")) as { asset_id: string; url: string }[]).map((a) => a);
const input: Input = {
    mode: "intent",
    text: "znowu poniedziałek",
    example_id: null,
    emotion: null,
    media: "ascii",
    exclude: [],
    sets: [...SETS],
    language: "pl",
};
const own = (set: SetType) =>
    pool(set, mono)
        .slice(0, PICKS.ascii)
        .map((a) => a.asset_id);
const code = (set: SetType, id: string) =>
    `${set[0]}${pool(set, mono).findIndex((a) => a.asset_id === id) + 1}`;
const WORDS: Record<SetType, string[]> = {
    balanced: ["PONIEDZIAŁEK", "", "ZNOWU?", "NIE\nZNOWU", "KAWA!", ""],
    literal: ["KAWA", "SERIO?", "", "DAM RADĘ", "", "BYLE DO PIĄTKU"],
    abstract: ["", "", "PIĄTEK GDZIE JESTEŚ", "OK", "TRZYMAM SIĘ", "HEJ"],
};
const answer = (words: Record<SetType, string[]>) =>
    JSON.stringify({
        status: "OK",
        ...Object.fromEntries(
            SETS.map((set) => [
                set,
                Object.fromEntries(
                    SLOTS.map((slot, i) => [
                        slot,
                        { meme: code(set, own(set)[i]!), caption: words[set][i]! },
                    ]),
                ),
            ]),
        ),
    });
const model = (text: string) => {
    const sent: Record<string, unknown>[] = [];
    const pick = picker({
        messages: {
            create: async (p) => {
                sent.push(p as unknown as Record<string, unknown>);
                return (async function* () {
                    yield {
                        type: "message_start",
                        message: { usage: { input_tokens: 5, output_tokens: 1 } },
                    };
                    yield { type: "content_block_delta", delta: { type: "text_delta", text } };
                    yield {
                        type: "message_delta",
                        delta: { stop_reason: "end_turn" },
                        usage: { output_tokens: 9 },
                    };
                })();
            },
        },
    });
    return { pick, sent };
};
const run = async (text: string) => {
    const { pick, sent } = model(text);
    const out = [];
    for await (const line of createRounds(pick, input, SECRET, Date.now(), mono)) out.push(line);
    return { out, sent };
};
const memes = (line: { options: Option[] }) =>
    line.options.flatMap((o) => [o, ...(o.join ? [o.join] : [])]);
const captions = (line: { options: Option[] }) =>
    Object.fromEntries(memes(line).map((o) => [o.asset_id, o.caption]));
const twoAndTwo = (line: { options: Option[] }) => {
    assert.equal(line.options.length, CONFIG.OPTIONS);
    assert.equal(line.options.filter((o) => o.join).length, 2);
    assert.ok(line.options.every((o) => !o.join?.join && o.join?.asset_id !== o.asset_id));
    assert.equal(new Set(memes(line).map((o) => o.asset_id)).size, PICKS.ascii);
};

test("#208 AC1 the mono memes live only in mono.json, load from Imgflip and keep the seven catalogue fields", () => {
    const file = read("catalogue/mono.json");
    const images = new Set(read("catalogue/images.json").map((a) => a.asset_id));
    assert.deepEqual(mono.map((a) => a.asset_id).sort(), file.map((a) => a.asset_id).sort());
    assert.deepEqual(
        file.filter((a) => images.has(a.asset_id)),
        [],
    );
    assert.ok(file.every((a) => a.url.startsWith("https://i.imgflip.com/")));
    assert.ok(
        mono.every(
            (a) =>
                Object.keys(a).sort().join() === "alt,asset_id,emotion,keywords,meaning,mime,url",
        ),
    );
    for (const set of SETS) {
        const ids = new Set(pool(set, mono).map((a) => a.asset_id));
        assert.ok(
            PRESETS.ascii[set].every((id) => ids.has(id)),
            set,
        );
        assert.equal(ASCII_MEMES.presetCaptions.pl[set].length, PICKS.ascii);
        assert.equal(ASCII_MEMES.presetCaptions.en[set].length, PICKS.ascii);
    }
});

test("ops#210 AC1 AC2 one streamed call gives three sets of 2 single and 2 double tiles from 6 unique memes, each with its caption or none", async () => {
    const { out, sent } = await run(answer(WORDS));
    assert.equal(sent.length, 1);
    assert.equal(out.length, SETS.length);
    for (const [i, set] of SETS.entries()) {
        const line = out[i]!;
        assert.equal(line.random, false, set);
        twoAndTwo(line);
        assert.deepEqual(
            captions(line),
            Object.fromEntries(own(set).map((id, k) => [id, WORDS[set][k]])),
        );
    }
    const request = JSON.stringify(sent[0]);
    assert.ok(request.includes("Language: Polski"));
    assert.ok(request.includes("Leave the caption empty"));
    assert.ok(request.includes('"required":["meme","caption"]'));
    assert.ok(request.includes('"required":["pick","second","third","fourth","fifth","sixth"]'));
});

test("ops#210 AC2 an invalid caption gives that set its 2 + 2 preset memes with their preset captions", async () => {
    const { out } = await run(
        answer({
            ...WORDS,
            literal: ["NIE 😀", "SERIO?", "", "A".repeat(CONFIG.CAPTION_MAX + 1), "", ""],
        }),
    );
    const [balanced, literal, abstract] = out;
    assert.equal(balanced!.random, false);
    assert.equal(abstract!.random, false);
    assert.equal(literal!.random, true);
    twoAndTwo(literal!);
    assert.deepEqual(
        captions(literal!),
        Object.fromEntries(
            PRESETS.ascii.literal.map((id, k) => [id, ASCII_MEMES.presetCaptions.pl.literal[k]]),
        ),
    );
});

test("#208 AC5 ASCII rounds run on every host and read no database", async () => {
    const env = {
        ANTHROPIC_API_KEY: "",
        RL_ROUNDS: { limit: async () => ({ success: true }) },
    } as unknown as Env;
    const ask = (host: string) =>
        api(
            new Request(`https://${host}/api/rounds`, {
                method: "POST",
                headers: { "accept-language": "pl" },
                body: JSON.stringify({ mode: "intent", text: "hej", media: "ascii" }),
            }),
            env,
        );
    const res = await ask("meme.serio.org.pl");
    assert.equal(res.status, 200);
    const lines = (await res.text())
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l) as { options: Option[] });
    assert.equal(lines.length, SETS.length);
    for (const [i, set] of SETS.entries()) {
        twoAndTwo(lines[i]!);
        assert.deepEqual(
            captions(lines[i]!),
            Object.fromEntries(
                PRESETS.ascii[set].map((id, k) => [id, ASCII_MEMES.presetCaptions.pl[set][k]]),
            ),
        );
    }
});

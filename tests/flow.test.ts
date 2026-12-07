import assert from "node:assert/strict";
import { test } from "node:test";
import { emotionAt, mood } from "../src/components/flow-pad.ts";
import { rerollBody, tidyCaption } from "../src/components/flow-media.ts";
import { marks, showStats } from "../src/components/flow-results.ts";
import { CONFIG } from "../src/lib/config.ts";
import { hasStt, stitch } from "../src/components/flow-voice.ts";
import { recall, remember } from "../src/lib/preferences.ts";

test("dictation is offered only with speech recognition and stitches overlapping results", () => {
    assert.equal(hasStt(), false);
    Object.assign(globalThis, { webkitSpeechRecognition: class {} });
    assert.equal(hasStt(), true);
    Reflect.deleteProperty(globalThis, "webkitSpeechRecognition");
    assert.equal(stitch(["Dzięki za", "za zaproszenie", "zaproszenie"]), "Dzięki za zaproszenie");
    assert.equal(stitch(["", "  hello ", "hello world"]), "hello world");
});

test("result tiles mark the pick, the AI pick, a shared pick or a dimmed tile", () => {
    const ids = ["a", "b", "c", "d"];
    assert.deepEqual(marks(ids, "b", "c"), ["dim", "human", "ai", "dim"]);
    assert.deepEqual(marks(ids, "b", "b"), ["dim", "same", "dim", "dim"]);
    assert.deepEqual(marks(ids, null, "d"), ["dim", "dim", "dim", "ai"]);
    assert.deepEqual(marks(ids, "a", "random"), ["human", "dim", "dim", "dim"]);
});

test("the pad maps a point to the four emotions: right joy, left sadness, top surprise, bottom calm", () => {
    assert.deepEqual(emotionAt(0.5, 0.5), { joy: 0, sadness: 0, surprise: 0, calm: 0 });
    assert.deepEqual(emotionAt(1, 0), { joy: 100, sadness: 0, surprise: 100, calm: 0 });
    assert.deepEqual(emotionAt(0.25, 0.9), { joy: 0, sadness: 50, surprise: 0, calm: 80 });
    assert.equal(mood(emotionAt(0.78, 0.24)), "joy");
    assert.equal(mood(emotionAt(0.52, 0.49)), null);
    assert.equal(mood(emotionAt(0.1, 0.45)), "sadness");
});

test("remembered preferences accept only allowed values and survive missing storage", () => {
    assert.equal(remember("k", "a"), false);
    assert.equal(recall("k", ["a"]), undefined);
    const store = new Map<string, string>();
    Object.assign(globalThis, {
        localStorage: {
            getItem: (k: string) => store.get(k) ?? null,
            setItem: (k: string, v: string) => store.set(k, v),
            removeItem: (k: string) => store.delete(k),
        },
    });
    assert.equal(remember("k", "b"), true);
    assert.equal(recall("k", ["a"]), undefined);
    remember("k", "a");
    assert.equal(recall("k", ["a"]), "a");
    remember("k", null);
    assert.equal(recall("k", ["a"]), undefined);
    Reflect.deleteProperty(globalThis, "localStorage");
});

test("a re-roll repeats the round with two emotions raised and the shown memes excluded", () => {
    const step = CONFIG.REROLL_STEP;
    const body = {
        mode: "reply" as const,
        media: "gif" as const,
        text: "hi",
        emotion: { joy: 60, sadness: 0, surprise: 95, calm: 0 },
    };
    const shown = ["a", "b", "c", "d"];
    assert.deepEqual(rerollBody(body, "happier", shown), {
        ...body,
        emotion: { joy: 60 + step, sadness: 0, surprise: CONFIG.EMOTION_MAX, calm: 0 },
        exclude: shown,
    });
    assert.deepEqual(rerollBody(body, "sadder", shown).emotion, {
        joy: 60,
        sadness: step,
        surprise: 95,
        calm: step,
    });
    assert.deepEqual(rerollBody({ ...body, emotion: null }, "sadder", shown).emotion, {
        joy: 0,
        sadness: step,
        surprise: 0,
        calm: step,
    });
    assert.deepEqual(rerollBody({ ...body, emotion: null }, "happier", []).emotion, {
        joy: step,
        sadness: 0,
        surprise: step,
        calm: 0,
    });
});

test("a caption keeps one line break and the length cap", () => {
    assert.equal(tidyCaption("  one \n two \n three "), "one\ntwo three");
    assert.equal(tidyCaption("x".repeat(CONFIG.CAPTION_MAX + 5)).length, CONFIG.CAPTION_MAX);
    assert.equal(tidyCaption("   "), "");
});

test("statistics plot agreement and scale dot area by comparable rounds", () => {
    const nodes: Record<string, { textContent: string; hidden: boolean }> = {};
    const node = (id: string): (typeof nodes)[string] =>
        (nodes[id] ??= {
            ...{
                textContent: "",
                hidden: true,
                style: {
                    set cssText(value: string) {
                        for (const pair of value.split(";")) {
                            const [key, val] = pair.split(":");
                            node(id + key).textContent = val!;
                        }
                    },
                    setProperty: (key: string, value: string) =>
                        (node(id + key).textContent = value),
                },
            },
        });
    Object.assign(globalThis, {
        document: { documentElement: { lang: "pl" }, getElementById: node },
    });
    const empty = { rounds: 5, same: 0, different: 0 };
    const groups = {
        yes: { rounds: 41, same: 26, different: 14 },
        no: { rounds: 80, same: 48, different: 32 },
        unknown: { rounds: 20, same: 10, different: 10 },
        skipped: { rounds: 60, same: 42, different: 18 },
    };
    showStats({ rounds: 201, votes: 141, different: 37, groups });
    assert.deepEqual(
        ["yes-percent", "no-percent", "unknown-percent", "skipped-percent", "stats-compared"].map(
            (id) => node(id).textContent,
        ),
        ["65%", "60%", "50%", "70%", "200"],
    );
    assert.deepEqual(
        ["yes", "no", "unknown", "skipped"].map((group) => node(group + "-share").textContent),
        ["20%", "40%", "10%", "30%"],
    );
    assert.equal(node("stats-plot--overall").textContent, "63%");
    assert.equal(node("yes-point--position").textContent, "65%");
    assert.equal(parseFloat(node("no-point--size").textContent), Math.sqrt(0.4));
    assert.equal(parseFloat(node("unknown-point--size").textContent), Math.sqrt(0.1));
    assert.equal(parseFloat(node("yes-point--size").textContent), Math.sqrt(0.2));
    assert.equal(node("stats").hidden, false);
    showStats({
        rounds: 20,
        votes: 0,
        different: null,
        groups: { yes: empty, no: empty, unknown: empty, skipped: empty },
    });
    assert.equal(node("yes-percent").textContent, "—");
    assert.equal(node("yes-point--size").textContent, "0");
    assert.equal(node("yes-share").textContent, "");
    assert.equal(node("stats-compared").textContent, "0");
    Reflect.deleteProperty(globalThis, "document");
});

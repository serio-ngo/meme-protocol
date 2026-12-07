import assert from "node:assert/strict";
import { test } from "node:test";
import { statText } from "../src/components/flow-browser.ts";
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

test("statistics print counts and shares in the page language and a dash below the minimum", () => {
    assert.equal(statText(null, "pl", true), "—");
    assert.equal(statText(54, "en", true), "54%");
    assert.equal(statText(1284, "en", false), "1,284");
    assert.equal(statText(1284, "pl", false), new Intl.NumberFormat("pl").format(1284));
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

test("statistics show both shares and the split bar, and hide the bar below the minimum", () => {
    const nodes: Record<string, { textContent: string; hidden: boolean }> = {};
    const node = (id: string): (typeof nodes)[string] =>
        (nodes[id] ??= {
            ...{ textContent: "", hidden: true, style: {} },
            ...{ querySelector: (tag: string) => node(`${id}:${tag}`) },
        });
    const document = { documentElement: { lang: "pl" }, getElementById: node };
    Object.assign(globalThis, { document });
    const n = { rounds: 0, same: 0, different: 0 };
    const groups = {
        yes: { rounds: 9, same: 4, different: 5 },
        no: n,
        unknown: { rounds: 3, same: 1, different: 2 },
        skipped: n,
    };
    showStats({ rounds: 12, votes: 12, different: 58, groups });
    const shown = ["yes-same:b", "yes-different:b", "total-different:b"].map(
        (id) => nodes[id]!.textContent,
    );
    assert.deepEqual(
        [...shown, nodes["no-same"]!.hidden, nodes.stats!.hidden],
        ["4", "5", "7", true, false],
    );
    showStats({ rounds: 1284, votes: 0, different: null, groups: { ...groups, yes: n } });
    assert.deepEqual([nodes["yes-same"]!.hidden, nodes["total-same:b"]!.textContent], [true, "1"]);
    Reflect.deleteProperty(globalThis, "document");
});

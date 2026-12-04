import assert from "node:assert/strict";
import { test } from "node:test";
import { speechRecognition } from "../src/components/flow-browser.ts";
import { marks, statText } from "../src/components/flow-results.ts";

test("dictation exists only where the browser has speech recognition and config enables it", () => {
    class Speech {}
    assert.equal(speechRecognition({ SpeechRecognition: Speech }, true), Speech);
    assert.equal(speechRecognition({ webkitSpeechRecognition: Speech }, true), Speech);
    assert.equal(speechRecognition({}, true), null);
    assert.equal(speechRecognition({ SpeechRecognition: Speech }, false), null);
    assert.equal(speechRecognition({ SpeechRecognition: Speech }), null);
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

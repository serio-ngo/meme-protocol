import assert from "node:assert/strict";
import { test } from "node:test";
import { cellText, pickOf, starts } from "../src/ascii/board.ts";

test("cells enter as empty, noise, glyph and leave as glyph, noise, empty", () => {
    const noise = "01";
    for (const [k, enter, leave] of [
        [-1, " ", "@"],
        [2, "@", " "],
    ] as const) {
        assert.equal(cellText("@", k, noise), enter);
        assert.equal(cellText("@", k, noise, true), leave);
    }
    for (const leaving of [false, true])
        assert.ok(noise.includes(cellText("@", 0.5, noise, leaving)));
    assert.equal(pickOf(""), " ");
});

test("starts fall inside the span and late cells start in the last share", () => {
    const at = starts(200, 100, 0.5, (i) => i % 2 === 1);
    assert.equal(at.length, 200);
    assert.ok(at.every((t) => t >= 0 && t < 100));
    assert.ok(at.filter((_, i) => i % 2 === 1).every((t) => t >= 50));
    assert.ok(starts(50, 100, 0, () => false).every((t) => t < 100));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { cellText } from "../src/ascii/board.ts";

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
});

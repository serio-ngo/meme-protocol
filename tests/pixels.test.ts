import assert from "node:assert/strict";
import { test } from "node:test";
import { ascii, ICONS, SPRITES } from "../src/components/pixels.ts";
import { ASCII_ART } from "../src/lib/config.ts";

const dense = ASCII_ART.ramp.at(-1)!;

test("a filled bitmap is dense inside, shaded at the half-cell edge and blank outside", () => {
    const art = ascii(["XX", "XX"], 1 / 3);
    assert.equal(art.lines[2]![3], dense);
    assert.notEqual(art.lines[0]![0], dense);
    assert.notEqual(art.lines[0]![0], " ");
    assert.equal(ascii(["..", ".."], 1 / 3).lines.join(""), "");
});

test("every background shape is one dense ASCII drawing no wider than its view box plus half a cell", () => {
    for (const sprite of SPRITES) {
        assert.ok(sprite.art.lines.some((l) => l.includes(dense)));
        assert.ok(
            sprite.art.lines.every(
                (l) => (l.length - 1) * sprite.art.cw < sprite.w + sprite.art.cw / 2,
            ),
        );
    }
});

test("every icon renders ASCII lines inside its square view box", () => {
    for (const icon of Object.values(ICONS)) {
        assert.ok(icon.lines.some((l) => l.includes(dense)));
        assert.match(icon.vb, /^-?[\d.]+ -?[\d.]+ \d+ \d+$/);
    }
});

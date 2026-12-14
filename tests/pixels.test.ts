import assert from "node:assert/strict";
import { test } from "node:test";
import { ascii, ICONS, memes, SPRITES } from "../src/components/pixels.ts";
import { ASCII_ART, DECOR } from "../src/lib/config.ts";

const dense = ASCII_ART.ramp.at(-1)!;

test("a filled bitmap is dense inside, shaded at the half-cell edge and blank outside", () => {
    const art = ascii(["XX", "XX"], 1 / 3);
    assert.equal(art.lines[2]![3], dense);
    assert.notEqual(art.lines[0]![0], dense);
    assert.notEqual(art.lines[0]![0], " ");
    assert.equal(ascii(["..", ".."], 1 / 3).lines.join(""), "");
});

test("sprite parts split the art without overlap and add up to the whole sprite", () => {
    const sprite = SPRITES[0]!;
    const rows = Math.max(...sprite.parts.map((p) => p.lines.length));
    for (let r = 0; r < rows; r++) {
        const seen = new Map<number, number>();
        for (const part of sprite.parts)
            [...(part.lines[r] ?? "")].forEach(
                (ch, c) => ch !== " " && seen.set(c, (seen.get(c) ?? 0) + 1),
            );
        for (const n of seen.values()) assert.equal(n, 1);
        const whole = ascii(memes[0]!, DECOR.spriteChar / DECOR.spriteCell).lines[r] ?? "";
        assert.equal(Math.max(-1, ...seen.keys()) + 1, whole.length);
        [...whole].forEach((ch, c) => assert.equal(seen.has(c), ch !== " "));
    }
});

test("every icon renders ASCII lines inside its square view box", () => {
    for (const icon of Object.values(ICONS)) {
        assert.ok(icon.lines.some((l) => l.includes(dense)));
        assert.match(icon.vb, /^-?[\d.]+ -?[\d.]+ \d+ \d+$/);
    }
});

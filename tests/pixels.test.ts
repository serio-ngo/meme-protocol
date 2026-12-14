import assert from "node:assert/strict";
import { test } from "node:test";
import { ascii, ICONS, SPRITES } from "../src/components/pixels.ts";

test("bitmaps become ASCII: dense inside, shaded at the edge, blank outside, for every icon and shape", () => {
    const [edge, inner] = [ascii("XX/XX", 1 / 3).lines[0]![0], ascii("XX/XX", 1 / 3).lines[2]![3]];
    assert.deepEqual(
        [inner, edge !== inner && edge !== " ", ascii("..", 1).lines.join("")],
        ["@", true, ""],
    );
    for (const art of [...Object.values(ICONS), ...SPRITES])
        assert.ok(art.lines.some((l) => l.includes("@")));
});

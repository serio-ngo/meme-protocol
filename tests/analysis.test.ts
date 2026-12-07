import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const db = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort())
    db.exec(readFileSync(`migrations/${file}`, "utf8"));
db.exec(`INSERT INTO rounds (token, mode, asset_ids, display_order, ai_pick, model, prompt_version, created_at, expires_at, human_pick, is_reroll, media_kind, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES
  ('legacy', 'intent', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'a', NULL, NULL, NULL, NULL, NULL, NULL),
  ('one', 'intent', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'b', 0, 'image', 19, 328, 36, 0),
  ('two', 'reply', '[]', '["e","f","g","h"]', NULL, 'm', 'p', 1796688000000, 0, 'none', 1, 'gif', 0, 128, 0, 1)`);
const [cards, rounds, exports, captions] = readFileSync("analysis/activity.sql", "utf8")
    .split(/;\s*$/m)
    .filter((sql) => sql.trim())
    .map((sql) => db.prepare(sql).all());

test("#28 AC1 one row per displayed card of instrumented rounds with its flags", () => {
    assert.equal(cards!.length, 8);
    assert.deepEqual(
        { ...cards![1] },
        {
            day: "2026-12-07",
            week: "2026-W50",
            mode: "intent",
            media: "image",
            reroll: 0,
            slot: 1,
            asset_id: "b",
            picked: 1,
            ai_picked: 0,
            ai_generated: 0,
            ai_edited: 0,
            manual: 0,
            auto_copy: 1,
            copy_image: 0,
            copy_link: 0,
            download_started: 1,
            native_share_completed: 0,
            exported_with_caption: 1,
        },
    );
    assert.equal(cards![4]!.ai_picked, null);
});

test("#28 AC2 per week the completed rounds and the None and re-roll shares", () => {
    assert.deepEqual(
        rounds!.map((r) => [r.rounds, r.none_rounds, r.none_of, r.reroll_rounds, r.reroll_of]),
        [[2, 1, 2, 1, 2]],
    );
});

test("#28 AC3 export rate split by picked, media and re-roll, never counting auto-copy", () => {
    assert.deepEqual(
        exports!.map((r) => [r.picked, r.media, r.reroll, r.exported, r.cards]),
        [
            [1, "image", 0, 1, 1],
            [0, "gif", 1, 1, 4],
            [0, "image", 0, 2, 3],
        ],
    );
});

test("#28 AC4 the AI edit rate and export rates of AI, hand-written and edited captions", () => {
    assert.deepEqual(
        captions!.map((r) => [r.measure, r.part, r.whole]),
        [
            ["ai_edit_rate", 1, 2],
            ["export_ai", 1, 2],
            ["export_edited", 1, 1],
            ["export_manual", 1, 1],
        ],
    );
});

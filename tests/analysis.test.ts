import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

const db = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort())
    db.exec(readFileSync(`migrations/${file}`, "utf8"));
const insert = db.prepare(
    "INSERT INTO rounds (token, mode, asset_ids, display_order, ai_pick, model, prompt_version, created_at, expires_at, human_pick, is_reroll, media_kind, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES (?, ?, '[]', ?, ?, 'm', 'p', ?, 0, ?, ?, ?, ?, ?, ?, ?)",
);
const monday = Date.UTC(2026, 11, 7);
insert.run(
    "legacy",
    "intent",
    '["a","b","c","d"]',
    "a",
    monday,
    "a",
    null,
    null,
    null,
    null,
    null,
    null,
);
insert.run(
    "one",
    "intent",
    '["a","b","c","d"]',
    "a",
    monday,
    "b",
    0,
    "image",
    1 | 2 | 16,
    8 | 256 | 64,
    4 | 32,
    0,
);
insert.run(
    "two",
    "reply",
    '["e","f","g","h"]',
    null,
    monday + 86_400_000,
    "none",
    1,
    "gif",
    0,
    128,
    0,
    1,
);
const [cards, rounds, exports, captions] = readFileSync("analysis/activity.sql", "utf8")
    .split(/;\s*$/m)
    .filter((sql) => sql.trim())
    .map((sql) =>
        db
            .prepare(sql)
            .all()
            .map((row) => ({ ...row })),
    );

test("#28 AC1 one row per displayed card of instrumented rounds with its flags", () => {
    assert.equal(cards!.length, 8);
    assert.deepEqual(cards![1], {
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
    });
    assert.equal(cards![4]!.ai_picked, null);
});

test("#28 AC2 per week the completed rounds, the share ending in None and the share of re-rolls", () => {
    assert.deepEqual(rounds, [
        {
            week: "2026-W50",
            rounds: 2,
            none_rounds: 1,
            none_of: 2,
            none_pct: 50,
            reroll_rounds: 1,
            reroll_of: 2,
            reroll_pct: 50,
        },
    ]);
});

test("#28 AC3 per week the export rate split by picked, media and re-roll, never counting auto-copy", () => {
    assert.deepEqual(exports, [
        {
            week: "2026-W50",
            picked: 1,
            media: "image",
            reroll: 0,
            exported: 1,
            cards: 1,
            export_pct: 100,
        },
        {
            week: "2026-W50",
            picked: 0,
            media: "gif",
            reroll: 1,
            exported: 1,
            cards: 4,
            export_pct: 25,
        },
        {
            week: "2026-W50",
            picked: 0,
            media: "image",
            reroll: 0,
            exported: 2,
            cards: 3,
            export_pct: 66.7,
        },
    ]);
});

test("#28 AC4 the AI edit rate and export rates of AI, hand-written and edited captions", () => {
    assert.deepEqual(
        captions!.map(({ measure, part, whole }) => [measure, part, whole]),
        [
            ["ai_edit_rate", 1, 2],
            ["export_ai", 1, 2],
            ["export_edited", 1, 1],
            ["export_manual", 1, 1],
        ],
    );
});

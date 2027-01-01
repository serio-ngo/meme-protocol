import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { choose } from "../src/lib/rounds.ts";
import { today } from "../src/lib/signs.ts";
import { d1 } from "./d1.ts";

const db = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort())
    db.exec(readFileSync(`migrations/${file}`, "utf8"));
db.exec(`INSERT INTO rounds (token, asset_ids, display_order, ai_pick, model, prompt_version, created_at, expires_at, human_pick, set_type, media_kind, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES
  ('legacy', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'a', NULL, NULL, NULL, NULL, NULL, NULL),
  ('one', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'b', 'literal', 'image', 19, 328, 36, 0),
  ('two', '[]', '["e","f","g","h"]', NULL, 'm', 'p', 1796688000000, 0, 'e', 'abstract', 'gif', 0, 128, 0, 1)`);
const [cards, rounds, exports, captions] = readFileSync("analysis/activity.sql", "utf8")
    .split(/;\s*$/m)
    .filter((sql) => sql.trim())
    .map((sql) => db.prepare(sql).all());

test("#28 AC1 one row per displayed card of instrumented rounds with its flags", () => {
    const row = (r: Record<string, unknown>) => Object.values(r).slice(0, 8).join(" ");
    const flags = (r: object) => Object.values(r).slice(8).join("");
    assert.deepEqual(
        [cards!.length, row(cards![1]!), row(cards![4]!)],
        [8, "2026-12-07 2026-W50 image literal 1 b 1 0", "2026-12-08 2026-W50 gif abstract 0 e 1 "],
    );
    assert.deepEqual([flags(cards![0]!), flags(cards![1]!)], ["110010000", "000100101"]);
});

test("#199 AC1 per week and set type the completed rounds and the human-AI agreement", () => {
    assert.deepEqual(
        rounds!.map((r) => [r.set_type, r.rounds, r.agreed, r.agreed_of]),
        [
            ["abstract", 1, null, 0],
            ["literal", 1, 0, 1],
        ],
    );
});

test("#199 AC2 export rate and rendered-caption count split by picked, media and set type", () => {
    assert.deepEqual(
        exports!.map((r) => [
            r.picked,
            r.media,
            r.set_type,
            r.exported,
            r.cards,
            r.exported_with_caption,
        ]),
        [
            [1, "gif", "abstract", 0, 1, 0],
            [1, "image", "literal", 1, 1, 1],
            [0, "gif", "abstract", 1, 3, 0],
            [0, "image", "literal", 2, 3, 0],
        ],
    );
});

test("#28 AC4 AI edit rate and any export on cards with AI, manual or edited captions", () => {
    assert.deepEqual(
        captions!.map((r) => [r.measure, r.part, r.whole]),
        [
            ["ai_edit_rate", 1, 2],
            ["any_export_ai_card", 1, 2],
            ["any_export_edited_card", 1, 1],
            ["any_export_manual_card", 1, 1],
        ],
    );
});

test("#199 AC1 an old None round stays in the round count but not in the agreement share", () => {
    const old = new DatabaseSync(":memory:");
    for (const file of readdirSync("migrations").sort())
        old.exec(readFileSync(`migrations/${file}`, "utf8"));
    old.exec(`INSERT INTO rounds (token, asset_ids, display_order, ai_pick, model, prompt_version, created_at, expires_at, human_pick, card_0_flags, card_1_flags, card_2_flags, card_3_flags) VALUES
  ('hit', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'a', 0, 0, 0, 0),
  ('none', '[]', '["a","b","c","d"]', 'a', 'm', 'p', 1796601600000, 0, 'none', 0, 0, 0, 0)`);
    const weekly = readFileSync("analysis/activity.sql", "utf8").split(/;\s*$/m)[1]!;
    assert.deepEqual(
        old
            .prepare(weekly)
            .all()
            .map((r) => [r.rounds, r.agreed, r.agreed_of, r.agreed_pct]),
        [[2, 1, 1, 100]],
    );
});

test("a game changes no result of the analysis queries", async (t) => {
    const games = d1(t);
    const results = () =>
        readFileSync("analysis/activity.sql", "utf8")
            .split(/;\s*$/m)
            .filter((sql) => sql.trim())
            .map((sql) => games.rows(sql));
    const before = results();
    const { sign } = await today(games, "test-secret");
    const res = await choose(
        games,
        { token: sign.round, asset_id: "0", from: 1983 },
        "test-secret",
    );
    assert.equal(res.status, 200);
    assert.deepEqual(results(), before);
});

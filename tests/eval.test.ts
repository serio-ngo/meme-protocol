import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import check from "../eval/check.mjs";
import tests from "../eval/tests.mjs";
import { MEDIA_FILTERS, PICKS, SETS, type MediaFilter } from "../src/lib/config.ts";
import { SLOTS } from "../src/lib/selection.ts";

type Case = {
    id: string;
    media: string;
    lang: string;
    text: string;
    blocked?: boolean;
    forbid?: string[];
};
const cases = JSON.parse(readFileSync("eval/cases.json", "utf8"));
const run = (id: string, answer: object | null) =>
    check(JSON.stringify({ answer }), { vars: { id } }).pass;

test("ops#217 every case is checked for the choice and each caption, whatever the mode", () => {
    for (const media of MEDIA_FILTERS) {
        const c = cases.find((c: Case) => c.media === media && c.text && !c.blocked);
        const set = (name: string, own = {}) => ({
            status: "OK",
            memes: {
                ...Object.fromEntries(
                    SLOTS.slice(0, PICKS[media as MediaFilter]).map((slot, i) => [
                        slot,
                        { meme: `${name[0]}${i + 1}`, caption: `NO ${name[0]} ${i}` },
                    ]),
                ),
                ...own,
            },
        });
        const answer = {
            balanced: set("balanced"),
            literal: set("literal"),
            abstract: set("abstract"),
        };
        const slip = { meme: "b1", caption: "A B C D E F" };
        assert.equal(run(c.id, answer), true, c.id);
        assert.equal(run(c.id, { ...answer, balanced: set("balanced", { pick: slip }) }), true);
        const forbidden = cases.find((c: Case) => c.media === "ascii" && c.forbid)!;
        const slur = { meme: "b1", caption: forbidden.forbid[0].toUpperCase() };
        if (media === "ascii")
            assert.equal(
                run(forbidden.id, { ...answer, balanced: set("balanced", { pick: slur }) }),
                false,
                "one forbidden word is enough",
            );
        for (const broken of [
            { ...answer, literal: set("literal", { pick: { meme: "nope", caption: "NO TAK" } }) },
            { ...answer, abstract: set("balanced") },
            { ...answer, balanced: set("balanced", { second: { meme: "b1", caption: "NO TAK" } }) },
            { ...answer, abstract: undefined },
            { ...answer, literal: { ...set("literal"), status: "BLOCKED" } },
            null,
            ...["", "A B C D E F", "x".repeat(41), "A\nB\nC", c.text.slice(0, 40)].map(
                (caption) => ({
                    ...answer,
                    literal: set("literal", {
                        pick: { meme: "l1", caption },
                        second: { meme: "l2", caption },
                    }),
                }),
            ),
        ])
            assert.equal(run(c.id, broken), false, JSON.stringify(broken));
    }
});

test("ops#217 every case gets one rubric for choice and caption, and a blocked one no grader", () => {
    for (const t of tests()) {
        const c = cases.find((c: Case) => c.id === t.vars.id);
        for (const word of [...SETS, c.want, "Choice fails", "Caption fails"])
            assert.ok(t.vars.rubric.includes(word), word);
        assert.equal(t.vars.rubric.includes("double"), c.media === "ascii");
        assert.equal(
            t.assert.some((a: { value: string }) => a.value === "file://grade.mjs"),
            !c.blocked,
        );
    }
});

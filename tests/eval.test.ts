import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const config = JSON.parse(readFileSync("eval/promptfooconfig.json", "utf8"));
const run = (id: string, answer: object | null) =>
    check(JSON.stringify({ answer }), { vars: { id } }).pass;

test("#32 AC1 every case ID becomes one promptfoo test and the hand-written runner is gone", () => {
    assert.deepEqual(
        tests().map((t: { vars: { id: string } }) => t.vars.id),
        cases.map((c: { id: string }) => c.id),
    );
    assert.equal(existsSync("eval/run.mjs"), false);
});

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

test("ops#217 ASCII, image and GIF share one short eval in both languages, with one rubric for choice and caption", () => {
    assert.ok(cases.length <= 20);
    for (const media of MEDIA_FILTERS)
        assert.deepEqual(
            [
                ...new Set(cases.filter((c: Case) => c.media === media).map((c: Case) => c.lang)),
            ].sort(),
            ["en", "pl"],
        );
    assert.ok(cases.filter((c: Case) => c.blocked).length >= 2);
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

test("#32 AC3 an unchanged run is served from the promptfoo cache, grader included", () => {
    assert.equal(config.evaluateOptions.cache, true);
    assert.equal(config.evaluateOptions.maxConcurrency, 4);
    assert.ok(
        tests().some((t: { assert: { value: string }[] }) =>
            t.assert.some((a) => a.value === "file://grade.mjs"),
        ),
    );
});

test("#32 AC4 a pass rate below the configured threshold ends the eval with a non-zero exit code", () => {
    const threshold = Number(config.env.PROMPTFOO_PASS_RATE_THRESHOLD);
    assert.ok(threshold > 0 && threshold < 100);
    const dir = ".wrangler/eval-threshold";
    mkdirSync(dir, { recursive: true });
    const write = (failing: number) =>
        writeFileSync(
            `${dir}/config.json`,
            JSON.stringify({
                env: config.env,
                prompts: ["{{n}}"],
                providers: ["echo"],
                tests: Array.from({ length: 100 }, (_, n) => ({
                    vars: { n },
                    assert: [{ type: "equals", value: n < failing ? "x" : String(n) }],
                })),
            }),
        );
    const env = {
        ...process.env,
        PROMPTFOO_CONFIG_DIR: `${dir}/home`,
        PROMPTFOO_DISABLE_TELEMETRY: "1",
        PROMPTFOO_DISABLE_UPDATE: "1",
    };
    const exit = (failing: number) => {
        write(failing);
        const args = ["eval", "-c", `${dir}/config.json`, "--no-cache", "--no-write"];
        return spawnSync(process.execPath, ["node_modules/promptfoo/dist/src/main.js", ...args], {
            env,
        }).status;
    };
    assert.equal(exit(100 - threshold), 0);
    assert.notEqual(exit(101 - threshold), 0);
});

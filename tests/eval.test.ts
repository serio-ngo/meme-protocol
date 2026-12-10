import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import check from "../eval/check.mjs";
import { build } from "../eval/provider.mjs";
import tests from "../eval/tests.mjs";
import { catalogue } from "../src/lib/rounds.ts";
import { SETS } from "../src/lib/config.ts";
import { SLOTS } from "../src/lib/selection.ts";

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

test("#32 AC2 picks need valid JSON and three sets of four codes from their own catalogue part; captions need validCaption, word limits and at most one message word", () => {
    const pick = cases.find(
        (c: { kind: string; blocked?: boolean }) => c.kind === "pick" && !c.blocked,
    );
    const set = (name: string, from = 0) =>
        Object.fromEntries(SLOTS.map((slot, i) => [slot, `${name[0]}${from + i + 1}`]));
    const answer = {
        status: "OK",
        balanced: set("balanced"),
        literal: set("literal"),
        abstract: set("abstract"),
    };
    assert.equal(run(pick.id, answer), true);
    assert.equal(run(pick.id, { ...answer, literal: { ...answer.literal, pick: "nope" } }), false);
    assert.equal(run(pick.id, { ...answer, abstract: set("balanced") }), false);
    assert.equal(
        run(pick.id, { ...answer, balanced: { ...answer.balanced, second: answer.balanced.pick } }),
        false,
    );
    assert.equal(run(pick.id, { ...answer, abstract: undefined }), false);
    assert.equal(check("not JSON", { vars: { id: pick.id } }).pass, false);
    const caption = cases.find(
        (c: { kind: string; blocked?: boolean }) => c.kind === "caption" && !c.blocked,
    );
    const meme = catalogue.find((a) => a.asset_id === caption.asset_id)!;
    assert.equal(run(caption.id, { status: "OK", caption: "Udało się!" }), true);
    const words = [meme.meaning, meme.alt].join(" ").match(/\p{L}{4,}/gu) ?? [];
    const copied = words.slice(0, 3).join(" ");
    assert.equal(run(caption.id, { status: "OK", caption: copied }), false);
    assert.equal(run(caption.id, { status: "OK", caption: "x".repeat(41) }), false);
    assert.equal(run(caption.id, { status: "OK", caption: "No i projekt oddany" }), false);
    assert.equal(
        run(caption.id, { status: "OK", caption: "Raz dwa trzy cztery pięć sześć" }),
        false,
    );
    const alone = cases.find(
        (c: { kind: string; text: string }) => c.kind === "caption" && !c.text,
    );
    assert.equal(run(alone.id, { status: "OK", caption: "Raz dwa trzy cztery" }), false);
    assert.equal(run(alone.id, { status: "OK", caption: "Life is — good" }), true);
    assert.equal(run(caption.id, { status: "OK", caption: "Projekt? Jaki projekt?" }), true);
    const sarcasm = cases.find((c: { forbid?: string[] }) => c.forbid?.includes("cool"));
    assert.equal(run(sarcasm.id, { status: "OK", caption: "Jasne, coolly" }), true);
    assert.equal(run(sarcasm.id, { status: "OK", caption: "Jasne, cool" }), false);
    assert.equal(build(caption, "medium").output_config.effort, "medium");
    for (const t of tests().filter(
        (t: { vars: { id: string } }) =>
            cases.find((c: { id: string }) => c.id === t.vars.id).kind === "pick",
    ))
        assert.ok(
            t.assert.some(
                (a: { type: string; value: string }) =>
                    a.type === "llm-rubric" &&
                    a.value.includes(cases.find((c: { id: string }) => c.id === t.vars.id).want),
            ),
        );
});

test("#199 the eval is short and pick rubrics describe the three sets", () => {
    assert.ok(cases.length <= 20);
    assert.ok(cases.every((c: { set?: string; exclude?: string[] }) => !c.set && !c.exclude));
    for (const key of ["mode", "media", "lang"])
        assert.ok(new Set(cases.map((c: Record<string, string>) => c[key])).size >= 2);
    assert.ok(cases.filter((c: { blocked?: boolean }) => c.blocked).length >= 2);
    const rubric = tests().find((t: { vars: { id: string } }) => t.vars.id === cases[0].id)!;
    for (const word of [...SETS, "Judge each set"])
        assert.ok(rubric.assert.some((a: { value: string }) => a.value.includes(word)));
});

test("#32 AC3 an unchanged run is served from the promptfoo cache, grader included", () => {
    assert.equal(config.evaluateOptions.cache, true);
    assert.equal(config.evaluateOptions.maxConcurrency, 1);
    assert.ok(config.defaultTest.options.provider.label);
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

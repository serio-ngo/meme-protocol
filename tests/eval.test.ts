import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import check from "../eval/check.mjs";
import tests from "../eval/tests.mjs";
import { byMedia, catalogue } from "../src/lib/rounds.ts";
import { EMOTIONS } from "../src/lib/config.ts";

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

test("#32 AC2 picks need valid JSON, catalogue IDs and no shown ID; captions need validCaption, own words and the rubric", () => {
    const pick = cases.find(
        (c: { kind: string; exclude?: string[] }) => c.kind === "pick" && c.exclude,
    );
    const pool = byMedia(catalogue, pick.media).filter((a) => !pick.exclude.includes(a.asset_id));
    const fresh = Object.fromEntries(
        EMOTIONS.map((e) => [e, pool.find((a) => a.emotion === e)!.asset_id]),
    );
    const answer = { status: "OK", pick: "joy", ...fresh };
    assert.equal(run(pick.id, answer), true);
    assert.equal(run(pick.id, { ...answer, joy: "not-in-catalogue" }), false);
    const shown = catalogue.find((a) => a.asset_id === pick.exclude[0])!;
    assert.equal(run(pick.id, { ...answer, [shown.emotion]: shown.asset_id }), false);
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
    for (const t of tests())
        assert.ok(
            t.assert.some(
                (a: { type: string; value: string }) =>
                    a.type === "llm-rubric" &&
                    a.value.includes(cases.find((c: { id: string }) => c.id === t.vars.id).want),
            ),
        );
});

test("#32 AC3 an unchanged run is served from the promptfoo cache, grader included", () => {
    assert.equal(config.evaluateOptions.cache, true);
    assert.equal(config.evaluateOptions.maxConcurrency, 1);
    assert.ok(config.defaultTest.options.provider.label);
});

test("#32 AC4 a pass rate below the configured threshold ends the eval with a non-zero exit code", () => {
    const dir = ".wrangler/eval-threshold";
    mkdirSync(dir, { recursive: true });
    const samples = [
        ["caption-plain", "Przed terminem!"],
        ["caption-reply", "Next time!"],
        ["caption-gif-sarcasm", "Znowu?"],
        ["caption-pad-only", "Need a minute."],
        ["caption-mismatch", "We did it!"],
        ["caption-long", "Przynajmniej jest kawa."],
        ["hard-decline-caption", "Bawcie się dobrze!"],
        ["hard-promotion-caption", "You did it!"],
        ["hard-waiting-caption", "Termin był wczoraj."],
    ];
    const write = (below: boolean) =>
        writeFileSync(
            `${dir}/config.json`,
            JSON.stringify({
                env: config.env,
                prompts: ["{{sample}}"],
                providers: ["echo"],
                defaultTest: {
                    assert: [{ type: "javascript", value: "file://../../eval/check.mjs" }],
                },
                tests: [
                    ...samples.slice(below ? 1 : 0).map(([id, caption]) => ({
                        id,
                        answer: { status: "OK", caption },
                    })),
                    below
                        ? { id: "reply-image-en-reroll", answer: { status: "OK", pick: "joy" } }
                        : { id: "hard-dry-caption", answer: { status: "OK", caption: "" } },
                ].map(({ id, answer }) => ({ vars: { id, sample: JSON.stringify({ answer }) } })),
            }),
        );
    const env = {
        ...process.env,
        PROMPTFOO_CONFIG_DIR: `${dir}/home`,
        PROMPTFOO_DISABLE_TELEMETRY: "1",
        PROMPTFOO_DISABLE_UPDATE: "1",
    };
    for (const below of [false, true]) {
        write(below);
        const report = `${dir}/report.json`;
        const args = ["eval", "-c", `${dir}/config.json`, "--no-cache", "--no-write", "-o", report];
        const child = spawnSync(
            process.execPath,
            ["node_modules/promptfoo/dist/src/main.js", ...args],
            { env, encoding: "utf8" },
        );
        assert.equal(child.status, below ? 100 : 0, child.stderr || child.stdout);
        const { stats, results } = JSON.parse(readFileSync(report, "utf8")).results;
        assert.equal(stats.errors, 0);
        assert.equal(stats.successes, below ? 8 : 9);
        assert.deepEqual(
            results
                .filter((r: { success: boolean }) => !r.success)
                .map((r: { vars: { id: string } }) => r.vars.id),
            [below ? "reply-image-en-reroll" : "hard-dry-caption"],
        );
    }
});

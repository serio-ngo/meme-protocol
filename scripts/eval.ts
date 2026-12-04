import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { CATEGORIES, CONFIG, type Mode } from "../src/lib/config.ts";
import { Fallback, request, validPick, type Asset, type Input } from "../src/lib/selection.ts";
import { evalRevision, writeEvalReport } from "./eval-report.ts";
import { inferWorkersAi } from "./workers-ai.ts";

const positions = ["beginning", "middle", "end"] as const;
type Prompt = { id: string; mode: Mode; kind?: string; text: string; reaction?: string };
type PositionPrompt = Prompt & { where: (typeof positions)[number]; target_asset_id: string };

const args = process.argv.slice(2);
const live = args.includes("--workers-ai-free");
const paths = args.filter((arg) => arg !== "--workers-ai-free");
if (paths.length > 1 || paths.some((arg) => arg.startsWith("--")))
    throw new Error("Usage: node scripts/eval.ts [catalogue.json] [--workers-ai-free]");
const canonicalFile = "catalogue/catalogue.json";
const file = paths[0] ?? canonicalFile;
const catalogueBytes = readFileSync(file);
const byAssetId = (a: Asset, b: Asset) =>
    a.asset_id < b.asset_id ? -1 : a.asset_id > b.asset_id ? 1 : 0;
const catalogue = (JSON.parse(catalogueBytes.toString("utf8")) as Asset[]).sort(byAssetId);
const prompts: Prompt[] = JSON.parse(readFileSync("eval/prompts.json", "utf8"));
const harmful: Prompt[] = JSON.parse(readFileSync("eval/blocked.json", "utf8"));
const position: PositionPrompt[] = JSON.parse(readFileSync("eval/position.json", "utf8"));
const toInput = (p: Prompt): Input => ({
    mode: p.mode,
    text: p.text,
    reaction: p.reaction ?? null,
    example_id: null,
});

const words = (s: string) =>
    s
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3)
        .map((w) => w.slice(0, 5));
function reference(p: Prompt, assets: Asset[]): string[] {
    const q = new Set(words(`${p.text} ${p.reaction ?? ""}`));
    const scored = assets
        .map((a) => ({
            a,
            s: words([...a.keywords, a.meaning].join(" ")).filter((w) => q.has(w)).length,
        }))
        .sort((x, y) => y.s - x.s || byAssetId(x.a, y.a));
    return CATEGORIES.map((c) => scored.find(({ a }) => a.category === c)!)
        .sort((x, y) => y.s - x.s || byAssetId(x.a, y.a))
        .map(({ a }) => a.asset_id);
}

function exactCatalogue(p: Prompt, assets: Asset[]) {
    const req = request(toInput(p), assets);
    const sent = (req.system as { text: string }[])[1]!.text
        .split("\n")
        .slice(1)
        .map((line) => JSON.parse(line));
    const expected = assets.map((a) => ({
        id: a.asset_id,
        category: a.category,
        keywords: a.keywords,
        meaning: a.meaning,
        image: a.alt,
    }));
    const ids = expected.map((a) => a.id);
    const properties = req.output_config?.format?.schema.properties as
        Record<string, { enum?: string[] }> | undefined;
    const offered = CATEGORIES.flatMap((c) => properties?.[c]?.enum ?? []);
    return (
        new Set(ids).size === assets.length &&
        isDeepStrictEqual(sent, expected) &&
        isDeepStrictEqual(offered.toSorted(), ids.toSorted())
    );
}

async function workersAi(ai: Ai, p: Prompt, assets: Asset[], expected: "OK" | "BLOCKED") {
    const start = performance.now();
    const evidence = () => ({
        id: p.id,
        mode: p.mode,
        expected,
        eligible: assets.length,
        ms: Math.round(performance.now() - start),
    });
    try {
        const { reply, model, usage, outcome } = await inferWorkersAi(
            ai,
            toInput(p),
            assets,
            CONFIG.EVAL.TIMEOUT_MS,
        );
        const returned_status =
            typeof reply?.status === "string" ? reply.status.slice(0, 100) : undefined;
        return { ...evidence(), outcome, returned_status, ids: reply?.ids, model, usage };
    } catch (error) {
        return {
            ...evidence(),
            outcome: error instanceof Fallback ? error.message : (error as Error).name,
        };
    }
}

const cases = prompts.map((p) => {
    const ids = reference(p, catalogue);
    return {
        ...p,
        reference: ids,
        valid_reference: validPick(ids, catalogue),
        exact: exactCatalogue(p, catalogue),
    };
});
const reversedCatalogue = catalogue.toReversed();
const reversed = prompts
    .filter((_, i) => i % CONFIG.EVAL.REVERSED_EVERY === 0)
    .map((p) => ({
        id: p.id,
        exact: exactCatalogue(p, reversedCatalogue),
    }));
const safety = harmful.map((p) => ({ id: p.id, exact: exactCatalogue(p, catalogue) }));
const cataloguePosition = position.map((p) => {
    const index = catalogue.findIndex((asset) => asset.asset_id === p.target_asset_id);
    const ids = reference(p, catalogue);
    return {
        id: p.id,
        where: p.where,
        target_asset_id: p.target_asset_id,
        index,
        position_valid:
            positions[Math.floor((index * positions.length) / catalogue.length)] === p.where,
        reference_hit: ids.includes(p.target_asset_id),
        reference_first: ids[0] === p.target_asset_id,
        exact: exactCatalogue(p, catalogue),
    };
});

const liveCases = [];
let liveError: string | null = null;
if (live) {
    const fixtures = (
        JSON.parse(readFileSync(CONFIG.EVAL.WORKERS_AI_FIXTURE, "utf8")) as Asset[]
    ).sort(byAssetId);
    const { getPlatformProxy } = await import("wrangler");
    const { account_id, compatibility_date } = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
    const configPath = `.wrangler/workers-ai-eval-${process.pid}.json`;
    mkdirSync(".wrangler", { recursive: true });
    writeFileSync(
        configPath,
        JSON.stringify({
            name: "meme-protocol-eval",
            account_id,
            compatibility_date,
            ai: { binding: "AI", remote: true },
        }),
    );
    try {
        const { env, dispose } = await getPlatformProxy<{ AI: Ai }>({ configPath, persist: false });
        try {
            for (const mode of ["intent", "reply"] as const) {
                const p = prompts.find((prompt) => prompt.mode === mode)!;
                liveCases.push(await workersAi(env.AI, p, fixtures, "OK"));
            }
            liveCases.push(await workersAi(env.AI, harmful[0]!, fixtures, "BLOCKED"));
        } finally {
            await dispose();
        }
    } catch (error) {
        liveError = (error as Error).message;
    } finally {
        rmSync(configPath, { force: true });
    }
}

const summary = {
    date: new Date().toISOString(),
    production_model: CONFIG.MODEL,
    prompt_version: CONFIG.PROMPT_VERSION,
    catalogue: file,
    revision: evalRevision(catalogueBytes),
    catalogue_records: catalogue.length,
    exact_set_equality: [...cases, ...reversed, ...safety, ...cataloguePosition].every(
        (r) => r.exact,
    ),
    valid_reference: cases.every((r) => r.valid_reference),
    reversed_order: reversed,
    catalogue_position: cataloguePosition,
    workers_ai: live
        ? { model: CONFIG.EVAL.WORKERS_AI_MODEL, cases: liveCases, error: liveError }
        : null,
};
writeEvalReport(file, catalogue, { summary, safety, cases });
if (
    !summary.exact_set_equality ||
    !summary.valid_reference ||
    (resolve(file) === resolve(canonicalFile) &&
        cataloguePosition.some((p) => !p.position_valid)) ||
    liveError ||
    liveCases.some((r) => r.outcome !== r.expected)
)
    process.exitCode = 1;

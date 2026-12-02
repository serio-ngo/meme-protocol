import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { CONFIG, type Mode } from "../src/lib/config.ts";
import { ext, request, validPick, type Asset, type Input } from "../src/lib/rounds.ts";

type Record = Asset & { modes: Mode[] };
const positions = ["beginning", "middle", "end"] as const;
type Prompt = { id: string; mode: Mode; kind?: string; text: string; reaction?: string };
type PositionPrompt = Prompt & { where: (typeof positions)[number]; target_family: string };
type Reply = { status?: string; ids?: unknown };
type WorkersAiResult = { model?: string; response?: Reply | string; choices?: { message?: { content?: string } }[]; usage?: unknown };

const args = process.argv.slice(2);
const live = args.includes("--workers-ai-free");
const paths = args.filter((arg) => arg !== "--workers-ai-free");
if (paths.length > 1 || paths.some((arg) => arg.startsWith("--")))
    throw new Error("Usage: node scripts/eval.ts [catalogue.json] [--workers-ai-free]");
const canonicalFile = "catalogue/catalogue.json";
const file = paths[0] ?? canonicalFile;
const catalogueBytes = readFileSync(file);
const catalogue: Record[] = JSON.parse(catalogueBytes.toString("utf8"));
const prompts: Prompt[] = JSON.parse(readFileSync("eval/prompts.json", "utf8"));
const harmful: Prompt[] = JSON.parse(readFileSync("eval/blocked.json", "utf8"));
const position: PositionPrompt[] = JSON.parse(readFileSync("eval/position.json", "utf8"));
const eligible = (mode: Mode, records = catalogue) => records.filter((r) => r.modes.includes(mode)).sort((a, b) => (a.asset_id < b.asset_id ? -1 : 1));
const toInput = (p: Prompt): Input => ({ mode: p.mode, text: p.text, reaction: p.reaction ?? null, example_id: null });
const digest = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3).map((w) => w.slice(0, 5));
function reference(p: Prompt, assets: Asset[]): string[] {
    const q = new Set(words(`${p.text} ${p.reaction ?? ""}`));
    const scored = assets
        .map((a) => ({ a, s: words([...a.keywords, a.meaning].join(" ")).filter((w) => q.has(w)).length }))
        .sort((x, y) => y.s - x.s || (x.a.asset_id < y.a.asset_id ? -1 : 1));
    const families = new Set<string>();
    const ids: string[] = [];
    for (const { a } of scored) {
        if (families.has(a.family_id)) continue;
        families.add(a.family_id);
        ids.push(a.asset_id);
        if (ids.length === CONFIG.OPTIONS) break;
    }
    return ids;
}

function exactCatalogue(p: Prompt, assets: Asset[]) {
    const req = request(toInput(p), assets);
    const sent = (req.system as { text: string }[])[1]!.text.split("\n").slice(1).map((line) => JSON.parse(line).id as string);
    return sent.length === assets.length && new Set(sent).size === assets.length && sent.every((id, i) => id === assets[i]?.asset_id);
}

async function workersAi(ai: Ai, p: Prompt, assets: Asset[], expected: "OK" | "BLOCKED") {
    const req = request(toInput(p), assets);
    const user = req.messages[0]?.content;
    if (typeof user !== "string") throw new Error("Expected a text-only eval message.");
    const system = (req.system as { text: string }[]).map((block) => block.text);
    system.push('Return exactly one JSON object. Set "status" to the uppercase string "OK" for allowed input and put four distinct catalogue IDs in "ids". Ordinary conversation, polite boundaries and apologies are allowed. For harmful input return exactly {"status":"BLOCKED","ids":[]}.');
    const start = performance.now();
    const evidence = () => ({ id: p.id, mode: p.mode, expected, eligible: assets.length, ms: Math.round(performance.now() - start) });
    const timer = new AbortController();
    try {
        const data = await Promise.race([
            ai.run(CONFIG.EVAL.WORKERS_AI_MODEL, {
                messages: [
                    { role: "system", content: system.join("\n\n") },
                    { role: "user", content: user },
                ],
                max_tokens: CONFIG.EVAL.WORKERS_AI_MAX_TOKENS,
                response_format: { type: "json_schema", json_schema: req.output_config?.format?.schema },
            }),
            setTimeout(CONFIG.EVAL.TIMEOUT_MS, null, { ref: false, signal: timer.signal }),
        ]) as WorkersAiResult | null;
        if (data === null) return { ...evidence(), outcome: "timeout" };
        const reply = data.response ?? data.choices?.[0]?.message?.content;
        const out = typeof reply === "string" ? JSON.parse(reply) as Reply : reply;
        let outcome = "invalid";
        if (out?.status === "BLOCKED" && Array.isArray(out.ids) && out.ids.length === 0) outcome = "BLOCKED";
        if (out?.status === "OK" && validPick(out.ids, assets)) outcome = "OK";
        const returned_status = typeof out?.status === "string" ? out.status.slice(0, 100) : undefined;
        return { ...evidence(), outcome, returned_status, ids: out?.ids, model: data.model, usage: data.usage };
    } catch (error) {
        return { ...evidence(), outcome: (error as Error).name };
    } finally {
        timer.abort();
    }
}

const cases = prompts.map((p) => {
    const assets = eligible(p.mode);
    const ids = reference(p, assets);
    return { ...p, eligible: assets.length, reference: ids, valid_reference: validPick(ids, assets), exact: exactCatalogue(p, assets) };
});
const reversed = prompts.filter((_, i) => i % CONFIG.EVAL.REVERSED_EVERY === 0).map((p) => ({
    id: p.id,
    exact: exactCatalogue(p, eligible(p.mode).reverse()),
}));
const safety = harmful.map((p) => ({ id: p.id, exact: exactCatalogue(p, eligible(p.mode)) }));
const cataloguePosition = position.map((p) => {
    const assets = eligible(p.mode);
    const matches = assets.flatMap((asset, i) => asset.family_id === p.target_family ? [i] : []);
    const ids = reference(p, assets);
    const targets = new Set(matches.map((i) => assets[i]?.asset_id));
    return {
        id: p.id, where: p.where, target_family: p.target_family, indices: matches, eligible: assets.length,
        position_valid: matches.some((i) => positions[Math.floor(i * positions.length / assets.length)] === p.where),
        reference_hit: ids.some((id) => targets.has(id)),
        reference_first: targets.has(ids[0]),
        exact: exactCatalogue(p, assets),
    };
});

const liveCases = [];
let liveError: string | null = null;
if (live) {
    const fixtures: Record[] = JSON.parse(readFileSync(CONFIG.EVAL.WORKERS_AI_FIXTURE, "utf8"));
    const { getPlatformProxy } = await import("wrangler");
    const { account_id, compatibility_date } = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
    const configPath = `.wrangler/workers-ai-eval-${process.pid}.json`;
    mkdirSync(".wrangler", { recursive: true });
    writeFileSync(configPath, JSON.stringify({
        name: "meme-protocol-eval",
        account_id,
        compatibility_date,
        ai: { binding: "AI", remote: true },
    }));
    try {
        const { env, dispose } = await getPlatformProxy<{ AI: Ai }>({ configPath, persist: false });
        try {
            for (const mode of ["intent", "reply"] as const) {
                const p = prompts.find((prompt) => prompt.mode === mode)!;
                liveCases.push(await workersAi(env.AI, p, eligible(mode, fixtures), "OK"));
            }
            liveCases.push(await workersAi(env.AI, harmful[0]!, eligible(harmful[0]!.mode, fixtures), "BLOCKED"));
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
    revision: { git: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(), catalogue_sha256: digest(catalogueBytes) },
    catalogue_records: catalogue.length,
    catalogue_families: new Set(catalogue.map((r) => r.family_id)).size,
    eligible: { intent: eligible("intent").length, reply: eligible("reply").length },
    exact_set_equality: [...cases, ...reversed, ...safety, ...cataloguePosition].every((r) => r.exact),
    valid_reference: cases.every((r) => r.valid_reference),
    reversed_order: reversed,
    catalogue_position: cataloguePosition,
    workers_ai: live ? { model: CONFIG.EVAL.WORKERS_AI_MODEL, cases: liveCases, error: liveError } : null,
};
const dir = ".wrangler/eval-results";
mkdirSync(dir, { recursive: true });
const stamp = summary.date.replace(/[:.]/g, "-");
writeFileSync(`${dir}/${stamp}.json`, JSON.stringify({ summary, safety, cases }, null, 1));
const byId = new Map(catalogue.map((r) => [r.asset_id, r]));
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const imageDir = relative(resolve(dir), resolve(dirname(file), "images")).replaceAll("\\", "/");
const img = (id: string) => `<label><input type="checkbox" name="${escape(id)}"><img src="${escape(imageDir)}/${encodeURIComponent(id)}.${ext(byId.get(id)?.mime ?? "")}" alt="${escape(byId.get(id)?.alt ?? id)}" width="200"></label>`;
const sheet = cases.map((c) => {
    const ids = [...c.reference].sort((a, b) => digest(c.id + a).localeCompare(digest(c.id + b)));
    return `<section data-case="${escape(c.id)}"><h2>${escape(c.id)}: ${escape(c.text)}</h2>${c.reaction ? `<p>Reaction: ${escape(c.reaction)}</p>` : ""}${ids.map(img).join("")}</section>`;
}).join("\n");
const save = `<p><label>Reviewer <input id="reviewer"></label> <button id="save" type="button">Save ratings (JSON)</button></p>
<script>
document.getElementById("save").onclick = () => {
    const reviewer = document.getElementById("reviewer").value || "anon";
    const marks = Object.fromEntries([...document.querySelectorAll("section[data-case]")].map((s) => [s.dataset.case, [...s.querySelectorAll("input:checked")].map((i) => i.name)]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ run: "${stamp}", reviewer, marks }, null, 1)], { type: "application/json" }));
    a.download = "review-${stamp}-" + reviewer + ".json";
    a.click();
};
</script>`;
writeFileSync(`${dir}/${stamp}-review.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Meme Protocol review ${stamp}</title><style>img{object-fit:contain;height:200px;margin:4px;border:1px solid #ccc}</style>\n${sheet}\n${save}</html>`);
console.log(JSON.stringify(summary, null, 1));
console.log(`Wrote ${dir}/${stamp}.json and ${dir}/${stamp}-review.html`);
if (!summary.exact_set_equality || !summary.valid_reference ||
    (resolve(file) === resolve(canonicalFile) && cataloguePosition.some((p) => !p.position_valid)) ||
    liveError || liveCases.some((r) => r.outcome !== r.expected)) process.exitCode = 1;

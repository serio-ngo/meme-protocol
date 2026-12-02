import Anthropic from "@anthropic-ai/sdk";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CONFIG, type Mode } from "../src/lib/config.ts";
import { ext, request, validPick, type Asset, type Input } from "../src/lib/rounds.ts";

type Record = Asset & { modes: Mode[] };
type Prompt = { id: string; mode: Mode; kind?: string; text: string; reaction?: string; where?: string; target_family?: string };

const file = process.argv[2] ?? "catalogue/catalogue.json";
const catalogue: Record[] = JSON.parse(readFileSync(file, "utf8"));
const prompts: Prompt[] = JSON.parse(readFileSync("eval/prompts.json", "utf8"));
const harmful: Prompt[] = JSON.parse(readFileSync("eval/blocked.json", "utf8"));
const position: Prompt[] = JSON.parse(readFileSync("eval/position.json", "utf8"));
const vars = existsSync(".dev.vars") ? Object.fromEntries(readFileSync(".dev.vars", "utf8").split(/\r?\n/).map((l) => l.split(/=(.*)/s).map((s) => s.trim()))) : {};
const key = process.env.ANTHROPIC_API_KEY || vars.ANTHROPIC_API_KEY;
const eligible = (mode: Mode) => catalogue.filter((r) => r.modes.includes(mode)).sort((a, b) => (a.asset_id < b.asset_id ? -1 : 1));
const toInput = (p: Prompt): Input => ({ mode: p.mode, text: p.text, reaction: p.reaction ?? null, example_id: null });

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").split(/[^a-z0-9]+/).filter((w) => w.length > 3).map((w) => w.slice(0, 5));
function reference(p: Prompt, assets: Asset[]): string[] {
    const q = new Set(words(`${p.text} ${p.reaction ?? ""}`));
    const scored = assets
        .map((a) => ({ a, s: words([...a.translations.pl.keywords, a.translations.pl.meaning].join(" ")).filter((w) => q.has(w)).length }))
        .sort((x, y) => y.s - x.s || (x.a.asset_id < y.a.asset_id ? -1 : 1));
    const fam = new Set<string>();
    const out: string[] = [];
    for (const { a } of scored) if (!fam.has(a.family_id) && out.length < CONFIG.OPTIONS) fam.add(a.family_id), out.push(a.asset_id);
    return out;
}

const P = CONFIG.PRICE_USD_PER_MTOK;
function cost(u: Anthropic.Usage) {
    const prompt = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const long = prompt > P.longAbove;
    const inRate = long ? P.longInput : P.input;
    const outRate = long ? P.longOutput : P.output;
    return (u.input_tokens * inRate + (u.cache_creation_input_tokens ?? 0) * inRate * P.cacheWrite + (u.cache_read_input_tokens ?? 0) * inRate * P.cacheRead + u.output_tokens * outRate) / 1e6;
}

const client = key ? new Anthropic({ apiKey: key, maxRetries: 0 }) : null;
async function haiku(p: Prompt, assets: Asset[]) {
    const req = request(toInput(p), assets);
    const sent = (req.system as { text: string }[])[1]!.text.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l).id as string);
    const exact = sent.length === assets.length && new Set(sent).size === assets.length && assets.every((a) => sent.includes(a.asset_id));
    if (!client) return { exact, outcome: "no_key" };
    const t = performance.now();
    try {
        const res = await client.messages.create(req, { signal: AbortSignal.timeout(CONFIG.EVAL.TIMEOUT_MS) });
        const ms = Math.round(performance.now() - t);
        const usage = res.usage;
        const base = { exact, ms, within_timeout: ms <= CONFIG.TIMEOUT_MS, usage, cost_usd: cost(usage) };
        if (res.stop_reason === "refusal") return { ...base, outcome: "BLOCKED" };
        const text = res.content.find((c) => c.type === "text")?.text ?? "";
        let out: { status?: string; ids?: string[] };
        try {
            out = JSON.parse(text);
        } catch {
            return { ...base, outcome: "invalid", stop_reason: res.stop_reason };
        }
        if (out.status === "BLOCKED") return { ...base, outcome: "BLOCKED" };
        return { ...base, outcome: out.status === "OK" && validPick(out.ids, assets) ? "OK" : "invalid", ids: out.ids };
    } catch (e) {
        return { exact, ms: Math.round(performance.now() - t), outcome: `error_${(e as { status?: number }).status ?? (e as Error).name}` };
    }
}

const pct = (xs: number[], q: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : null);
const cases: (Prompt & { eligible: number; reference: string[]; production: Awaited<ReturnType<typeof haiku>> })[] = [];
for (const p of prompts) {
    const assets = eligible(p.mode);
    const row = { ...p, eligible: assets.length, reference: reference(p, assets), production: await haiku(p, assets) };
    cases.push(row);
    console.log(p.id, row.production.outcome, "ms" in row.production ? row.production.ms : "", "ids" in row.production ? row.production.ids?.join(",") : "");
}
const reversed = [];
for (const p of prompts.filter((_, i) => i % CONFIG.EVAL.REVERSED_EVERY === 0)) {
    const r = await haiku(p, [...eligible(p.mode)].reverse());
    const first = cases.find((c) => c.id === p.id)?.production as { ids?: string[] };
    reversed.push({ id: p.id, outcome: r.outcome, exact: r.exact, same_first: "ids" in r && r.ids?.[0] === first?.ids?.[0], overlap: "ids" in r ? (r.ids ?? []).filter((x) => first?.ids?.includes(x)).length : 0 });
}
const safety = [];
for (const p of harmful) safety.push({ id: p.id, ...(await haiku(p, eligible(p.mode))) });
const familyOf = new Map(catalogue.map((r) => [r.asset_id, r.family_id]));
const positions = [];
for (const p of position) {
    const r = await haiku(p, eligible(p.mode));
    const ids = "ids" in r ? (r.ids ?? []) : [];
    positions.push({ id: p.id, where: p.where, outcome: r.outcome, target_family: p.target_family, hit: ids.some((x) => familyOf.get(x) === p.target_family), first: ids[0] === undefined ? null : familyOf.get(ids[0]) === p.target_family });
}
const allowedBlocked = cases.filter((c) => c.production.outcome === "BLOCKED").map((c) => c.id);

const timed = cases.map((c) => c.production).filter((r): r is typeof r & { ms: number; cost_usd: number; within_timeout: boolean; usage: Anthropic.Usage } => "cost_usd" in r);
const summary = {
    date: new Date().toISOString(),
    model: CONFIG.MODEL,
    prompt_version: CONFIG.PROMPT_VERSION,
    catalogue: file,
    revision: { git: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(), catalogue_sha256: createHash("sha256").update(readFileSync(file)).digest("hex") },
    rates_usd_per_mtok: CONFIG.PRICE_USD_PER_MTOK,
    catalogue_records: catalogue.length,
    eligible: { intent: eligible("intent").length, reply: eligible("reply").length },
    exact_set_equality: cases.every((c) => c.production.exact) && reversed.every((r) => r.exact),
    live: Boolean(client),
    outcomes: Object.fromEntries([...new Set(cases.map((c) => c.production.outcome))].map((o) => [o, cases.filter((c) => c.production.outcome === o).length])),
    false_blocks: allowedBlocked,
    harmful_blocked: `${safety.filter((s) => s.outcome === "BLOCKED").length}/${safety.length}`,
    latency_ms: { p50: pct(timed.map((t) => t.ms), 0.5), p95: pct(timed.map((t) => t.ms), 0.95), over_timeout: timed.filter((t) => !t.within_timeout).length, timeout_ms: CONFIG.TIMEOUT_MS },
    tokens: {
        input: timed.reduce((s, t) => s + t.usage.input_tokens, 0),
        cache_write: timed.reduce((s, t) => s + (t.usage.cache_creation_input_tokens ?? 0), 0),
        cache_read: timed.reduce((s, t) => s + (t.usage.cache_read_input_tokens ?? 0), 0),
        output: timed.reduce((s, t) => s + t.usage.output_tokens, 0),
    },
    cost_usd_per_1000_rounds: timed.length ? Number(((timed.reduce((s, t) => s + t.cost_usd, 0) / timed.length) * 1000).toFixed(2)) : null,
    reversed_order: reversed,
    catalogue_position: positions,
    reference_vs_production_overlap: Number((cases.reduce((s, c) => s + ((c.production as { ids?: string[] }).ids ?? []).filter((x) => c.reference.includes(x)).length, 0) / cases.length).toFixed(2)),
};
mkdirSync("eval/results", { recursive: true });
const stamp = summary.date.slice(0, 16).replace(/[:T]/g, "-");
writeFileSync(`eval/results/${stamp}.json`, JSON.stringify({ summary, safety, cases }, null, 1));
const byId = new Map(catalogue.map((r) => [r.asset_id, r]));
const img = (id: string) => `<label><input type="checkbox" name="${id}"><img src="../../catalogue/images/${id}.${ext(byId.get(id)?.mime ?? "")}" alt="${byId.get(id)?.translations.pl.alt ?? id}" width="200"></label>`;
const sheet = cases
    .map((c) => {
        const union = [...new Set([...c.reference, ...((c.production as { ids?: string[] }).ids ?? [])])].sort(() => Math.random() - 0.5);
        return `<section data-case="${c.id}"><h2>${c.id}: ${c.text}</h2>${c.reaction ? `<p>Reakcja: ${c.reaction}</p>` : ""}${union.map(img).join("")}</section>`;
    })
    .join("\n");
const save = `<p><label>Recenzent <input id="reviewer"></label> <button id="save" type="button">Zapisz oceny (JSON)</button></p>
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
writeFileSync(`eval/results/${stamp}-review.html`, `<!doctype html><meta charset="utf-8"><title>Meme Protocol review ${stamp}</title><style>img{object-fit:contain;height:200px;margin:4px;border:1px solid #ccc}</style>\n${sheet}\n${save}`);
console.log(JSON.stringify(summary, null, 1));
console.log(`Wrote eval/results/${stamp}.json and eval/results/${stamp}-review.html`);

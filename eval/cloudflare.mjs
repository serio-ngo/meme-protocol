import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
    appendFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { EVAL } from "../src/lib/config.ts";

const { values } = parseArgs({
    options: {
        live: { type: "boolean" },
        structured: { type: "boolean" },
        captions: { type: "boolean" },
        "dry-run": { type: "boolean" },
        "free-plan-confirmed": { type: "boolean" },
        day: { type: "string" },
        base: { type: "string", default: EVAL.base },
        fixtures: { type: "string" },
        phase: { type: "string" },
        model: { type: "string", default: EVAL.model },
        limit: { type: "string" },
        "until-quota": { type: "boolean" },
        "budget-neurons": { type: "string" },
        emit: { type: "boolean" },
    },
});
const { live, model, day } = values;
const budget = Number(values["budget-neurons"] ?? EVAL.budgetNeurons);
if (!Number.isInteger(budget) || budget <= 0 || budget > 10000)
    throw Error("Invalid Neuron budget");
const read = (p) => readFileSync(p, "utf8").replace(/^\uFEFF/, "");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 10_000_000 });
const base = git("rev-parse", "--verify", "--end-of-options", values.base + "^{commit}").trim();
const dir = ".wrangler/semantic-eval";
const captions = !!values.captions;
const allCases = JSON.parse(read(`eval/${captions ? "captions" : "cases"}.json`));
const fixtures = values.fixtures?.split(",");
if (fixtures?.some((id) => !allCases.some((c) => c.id === id))) throw Error("Unknown fixture");
const cases = fixtures ? fixtures.map((id) => allCases.find((c) => c.id === id)) : allCases;
const phase = values.phase;
if (phase != null && !/^[a-z0-9-]+$/.test(phase)) throw Error("Invalid phase");
const order = captions ? ["image"] : ["image", "gif"];
const emotions = ["joy", "sadness", "surprise", "calm"];
const adapter = captions
    ? "Return only a JSON object with keys status (OK or BLOCKED) and caption."
    : "Return only a JSON object with keys status (OK or BLOCKED), pick (joy, sadness, surprise or calm), joy, sadness, surprise, calm (each value is an exact ID listed under the ## heading of that same emotion; never reuse an ID).";
const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
const copied = (caption, a) => {
    const own = words(caption),
        meme = new Set(words([a.meaning, a.alt, ...a.keywords].join(" ")));
    return own.length > 0 && own.filter((w) => meme.has(w)).length / own.length >= 0.5;
};
const versions = {};
const dataUrl = (s) =>
    "data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(s)).toString("base64");
for (const variant of ["base", "worktree"]) {
    const source = (p) => (variant === "base" ? git("show", base + ":" + p) : read(p));
    const config = source("src/lib/config.ts"),
        selection = source("src/lib/selection.ts");
    const { request, validPick, captionRequest, validCaption } = await import(
        dataUrl(selection.replace('"./config.ts"', JSON.stringify(dataUrl(config))))
    );
    if (captions && !captionRequest) continue;
    versions[variant] = {
        request,
        validPick,
        captionRequest,
        validCaption,
        promptHash: sha(selection + config),
        media: {},
    };
    for (const media of order) {
        const assets = JSON.parse(
            source("catalogue/" + (media === "image" ? "images" : "gifs") + ".json"),
        );
        versions[variant].media[media] = { assets, hash: sha(JSON.stringify(assets)) };
    }
}
const limit = values.limit
    ? Number(values.limit)
    : values["until-quota"]
      ? Infinity
      : cases.length * 4;
if ((!Number.isSafeInteger(limit) || limit <= 0) && limit !== Infinity)
    throw Error("Invalid limit");
if (!model.startsWith("@cf/")) throw Error("Native Workers AI model required");
const utc = () => new Date().toISOString().slice(0, 10);
if (live && (values["dry-run"] || !values["free-plan-confirmed"] || utc() !== day))
    throw Error(
        "Confirm the Workers Free plan, then pass --free-plan-confirmed --day=<today in UTC>",
    );
const log =
    dir +
    "/" +
    (day ?? utc()) +
    (values.structured ? "-structured" : "") +
    (captions ? "-captions" : "") +
    (phase ? "-" + phase : "") +
    ".jsonl";
const rows = existsSync(log)
    ? read(log)
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((s) => JSON.parse(s))
    : [];
const done = new Set(
    rows.filter((r) => r.status === "ok" || r.status === "invalid").map((r) => r.key),
);
const count = Object.fromEntries(
    Object.entries(versions).map(([v, d]) => [
        v,
        Object.fromEntries(order.map((m) => [m, d.media[m].assets.length])),
    ]),
);
console.log(JSON.stringify({ model, cases: cases.length, count, live: !!live, log }));
for (const [i, c] of allCases.entries())
    if (
        allCases.findIndex((d) => d.id === c.id) !== i ||
        !["intent", "reply"].includes(c.mode) ||
        (captions &&
            (!["pl", "en"].includes(c.lang) ||
                !versions.worktree.media.image.assets
                    .concat(JSON.parse(read("catalogue/gifs.json")))
                    .some((a) => a.asset_id === c.asset_id))) ||
        !(c.text || c.emotion) ||
        (c.emotion && Object.keys(c.emotion).join() !== emotions.join()) ||
        (c.pick != null && !emotions.includes(c.pick))
    )
        throw Error("Invalid fixture " + c.id);
for (const [v, d] of Object.entries(versions))
    for (const m of order)
        if (emotions.some((e) => !d.media[m].assets.some((a) => a.emotion === e)))
            throw Error(`No ${m} spread in ${v}`);
const job = (c, m, v, cycle) => {
    const { request, validPick, captionRequest, validCaption, promptHash, media } = versions[v],
        { assets, hash } = media[m];
    const shift = cycle ? (cycle * 97) % assets.length : 0;
    const pool = shift ? [...assets.slice(shift), ...assets.slice(0, shift)] : assets;
    const input = {
        mode: c.mode,
        text: c.text,
        example_id: null,
        emotion: c.emotion,
        media: m,
        exclude: c.exclude ?? [],
    };
    const asset = captions
        ? [...assets, ...JSON.parse(read("catalogue/gifs.json"))].find(
              (a) => a.asset_id === c.asset_id,
          )
        : null;
    const req = captions
        ? captionRequest({ ...input, language: c.lang, asset })
        : request(input, pool);
    const messages = [
        {
            role: "system",
            content: [...req.system.map((s) => s.text), adapter].join("\n\n"),
        },
        ...req.messages,
    ];
    const options = {
        model,
        messages,
        max_tokens: EVAL.maxTokens,
        chat_template_kwargs: { enable_thinking: false },
        stream: false,
        temperature: 0,
        ...(values.structured
            ? {
                  response_format: {
                      type: "json_schema",
                      json_schema: {
                          name: "selection",
                          strict: true,
                          schema: req.output_config.format.schema,
                      },
                  },
              }
            : {}),
    };
    const key = sha(JSON.stringify([v, hash, options, c.id, cycle]));
    return { key, options, pool, shift, assets, asset, hash, validPick, validCaption, promptHash };
};
const report = () => {
    const byKey = new Map(rows.map((r) => [r.key, r]));
    for (const variant of Object.keys(versions)) {
        const runs = cases.flatMap((c) =>
            order.map((m) => ({ c, m, r: byKey.get(job(c, m, variant, 0).key) })),
        );
        const done = runs.filter(({ r }) => r?.status === "ok" || r?.status === "invalid");
        const happy = runs.filter(({ c }) => c.pick);
        const ms = done.map(({ r }) => r.latencyMs).sort((a, b) => a - b);
        console.log(
            JSON.stringify({
                variant,
                processed: `${done.length}/${runs.length}`,
                missing: runs.filter((x) => !done.includes(x)).map(({ c, m }) => `${c.id}:${m}`),
                spread: `${done.filter(({ r }) => r.status === "ok").length}/${done.length}`,
                happy: `${happy.filter(({ c, r }) => r?.status === "ok" && r.pick === c.pick).length}/${happy.length}`,
                latencyMs: { median: ms[ms.length >> 1] ?? null, max: ms.at(-1) ?? null },
            }),
        );
    }
};
report();
if (values.emit) {
    const out = dir + "/prompts/" + (captions ? "captions" : "picks");
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    for (const c of cases)
        for (const m of order)
            writeFileSync(
                `${out}/${c.id}${captions ? "" : "-" + m}.txt`,
                job(c, m, "worktree", 0)
                    .options.messages.map((x) => x.content)
                    .join("\n\n"),
            );
    process.exit(0);
}
if (!live) process.exit(0);
mkdirSync(dir, { recursive: true });
const dailyRows = readdirSync(dir)
    .filter((name) => name.startsWith(day) && name.endsWith(".jsonl"))
    .flatMap((name) =>
        read(dir + "/" + name)
            .trim()
            .split("\n")
            .filter(Boolean)
            .map(JSON.parse),
    );
if (dailyRows.some((r) => r.status === "quota")) {
    console.log("3036 already recorded for " + day);
    process.exit(0);
}
let used = dailyRows.reduce((n, r) => n + (r.usage?.neurons ?? 0), 0);
let reserve = Math.max(200, ...dailyRows.map((r) => r.usage?.neurons ?? 0));
const capped = () => {
    if (used + reserve <= budget) return false;
    console.log(JSON.stringify({ status: "local-neuron-budget", used, reserve, budget }));
    return true;
};
if (capped()) process.exit(0);
const account = read("wrangler.jsonc").match(/"account_id"\s*:\s*"([a-f0-9]{32})"/)?.[1];
if (!account) throw Error("No account in wrangler config");
function readToken() {
    try {
        return JSON.parse(
            execFileSync(
                process.execPath,
                ["node_modules/wrangler/bin/wrangler.js", "auth", "token", "--json"],
                { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
            ),
        ).token;
    } catch {
        throw Error("Wrangler token unavailable");
    }
}
const token = process.env.CLOUDFLARE_API_TOKEN || readToken();
if (typeof token !== "string" || !token) throw Error("Cloudflare token unavailable");
let sent = 0,
    last = 0;
const save = (r) => {
    rows.push(r);
    appendFileSync(log, JSON.stringify(r) + "\n");
    console.log(
        JSON.stringify({
            fixture: r.fixture,
            media: r.media,
            variant: r.variant,
            status: r.status,
            http: r.http,
            codes: r.codes,
            latencyMs: r.latencyMs,
        }),
    );
};
outer: for (let cycle = 0; values["until-quota"] || cycle === 0; cycle++)
    for (const [index, c] of cases.entries())
        for (const m of order)
            for (const v of ((index + cycle) % 2
                ? ["worktree", "base"]
                : ["base", "worktree"]
            ).filter((name) => versions[name])) {
                const {
                    key,
                    options,
                    pool,
                    shift,
                    assets,
                    asset,
                    hash,
                    validPick,
                    validCaption,
                    promptHash,
                } = job(c, m, v, cycle);
                if (done.has(key)) continue;
                if (sent >= limit || capped()) break outer;
                await sleep(Math.max(0, last + EVAL.paceMs - Date.now()));
                if (
                    utc() !== day ||
                    Date.now() + 90_000 >= Date.parse(day + "T00:00:00.000Z") + 86400_000
                ) {
                    console.log("UTC day guard");
                    break outer;
                }
                last = Date.now();
                sent++;
                const row = {
                    key,
                    at: new Date(last).toISOString(),
                    model,
                    variant: v,
                    base,
                    fixture: c.id,
                    lang: c.lang,
                    mode: c.mode,
                    expect: c.expect,
                    text: c.text,
                    emotion: c.emotion,
                    media: m,
                    cycle,
                    shift,
                    catalogue: hash,
                    n: assets.length,
                    promptHash,
                    requestHash: sha(JSON.stringify(options)),
                };
                let res, raw;
                try {
                    res = await fetch(
                        "https://api.cloudflare.com/client/v4/accounts/" +
                            account +
                            "/ai/run/" +
                            model,
                        {
                            method: "POST",
                            headers: {
                                authorization: "Bearer " + token,
                                "content-type": "application/json",
                            },
                            body: JSON.stringify({ ...options, model: undefined }),
                            signal: AbortSignal.timeout(85_000),
                        },
                    );
                    raw = await res.text();
                } catch {
                    save({ ...row, status: "network-error", latencyMs: Date.now() - last });
                    break outer;
                }
                let data;
                try {
                    data = JSON.parse(raw);
                } catch {
                    data = {};
                }
                const codes = [...(data.errors ?? []).map((e) => e.code), data.error?.code].filter(
                    (x) => x != null,
                );
                const usage = data.result?.usage ?? data.usage ?? null;
                const metered = Number.isFinite(usage?.neurons);
                if (metered) {
                    used += usage.neurons;
                    reserve = Math.max(reserve, usage.neurons);
                }
                const meta = {
                    ...row,
                    http: res.status,
                    codes,
                    latencyMs: Date.now() - last,
                    usage,
                };
                if (!res.ok || data.success === false || data.error) {
                    const status = /\b3036\b/.test(raw) ? "quota" : "provider-error";
                    save({
                        ...meta,
                        status,
                        detail: String(
                            data.error?.message ?? data.errors?.[0]?.message ?? "",
                        ).slice(0, 400),
                    });
                    break outer;
                }
                const choice = data.result?.choices?.[0] ?? data.choices?.[0],
                    content = choice?.message?.content ?? data.result?.response ?? "";
                let out;
                try {
                    out = JSON.parse(
                        content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, ""),
                    );
                } catch {
                    out = null;
                }
                const ids = emotions.map((e) => out?.[e]),
                    byId = new Map(pool.map((a) => [a.asset_id, a]));
                const caption = typeof out?.caption === "string" ? out.caption.trim() : null;
                const valid = captions
                    ? (c.blocked
                          ? out?.status === "BLOCKED" && out.caption === ""
                          : out?.status === "OK" &&
                            validCaption(caption) &&
                            !copied(caption, asset) &&
                            !c.forbid.some((w) => caption.toLowerCase().includes(w))) &&
                      Object.keys(out).length === 2
                    : (c.blocked
                          ? out?.status === "BLOCKED"
                          : out?.status === "OK" &&
                            emotions.includes(out.pick) &&
                            validPick(ids, pool) &&
                            emotions.every((e, i) => byId.get(ids[i])?.emotion === e)) &&
                      Object.keys(out).length === 6;
                save({
                    ...meta,
                    status: valid ? "ok" : "invalid",
                    finish: choice?.finish_reason ?? null,
                    response: content.slice(0, 6000),
                    pick: out?.pick ?? null,
                    caption,
                    picks: Object.fromEntries(
                        emotions.map((e, i) => [e, byId.get(ids[i]) ?? ids[i] ?? null]),
                    ),
                });
                done.add(key);
                if (!metered) {
                    console.log("Missing Neuron estimate; stopping");
                    break outer;
                }
            }
report();

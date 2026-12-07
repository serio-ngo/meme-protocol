import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { EMOTIONS, SERVER } from "../src/lib/config.ts";
import { captionRequest, request, validCaption, validPick } from "../src/lib/selection.ts";

const dir = process.env.MEME_EVAL_DIR || ".wrangler/eval";
const json = (p, fallback) =>
    existsSync(p) ? JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, "")) : fallback;
const cases = json("eval/cases.json");
const catalogues = Object.fromEntries(
    ["image", "gif"].map((m) => [m, json(`catalogue/${m === "gif" ? "gifs" : "images"}.json`)]),
);
const byId = new Map(Object.values(catalogues).flatMap((list) => list.map((a) => [a.asset_id, a])));
const find = (id) => cases.find((c) => c.id === id) ?? fail("Unknown case " + id);
function fail(message) {
    throw Error(message);
}
const version = (c) =>
    c.kind === "caption" ? SERVER.CAPTION.promptVersion : SERVER.PROMPT_VERSION;
const input = (c) => ({
    mode: c.mode,
    text: c.text,
    example_id: null,
    emotion: c.emotion,
    media: c.media,
    exclude: c.exclude ?? [],
});
const build = (c) =>
    c.kind === "caption"
        ? captionRequest(
              { ...input(c), language: c.lang, asset: byId.get(c.asset_id) },
              process.env.MEME_EVAL_TEXT_ONLY !== "1",
          )
        : request(input(c), catalogues[c.media]);
const format = (c) =>
    c.kind === "caption"
        ? 'Return only this JSON object: {"status": "OK" or "BLOCKED", "caption": string}.'
        : `Return only this JSON object: {"status": "OK" or "BLOCKED", "pick": one of ${EMOTIONS.join(", ")}, ${EMOTIONS.map((e) => `"${e}": an ID listed under ## ${e}`).join(", ")}}. Never reuse an ID.`;
const prompt = (c) => {
    const r = build(c);
    return [
        ...r.system.map((s) => s.text),
        format(c),
        ...r.messages.flatMap((m) =>
            typeof m.content === "string"
                ? m.content
                : m.content.map((b) => (b.type === "text" ? b.text : JSON.stringify(b))),
        ),
    ].join("\n\n");
};
const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
const copied = (caption, a) => {
    const own = words(caption),
        meme = new Set(words([a.meaning, a.alt, ...a.keywords].join(" ")));
    const overlap = own.filter((w) => meme.has(w)).length;
    return overlap >= 3 && overlap / own.length >= 0.5;
};

function score(c, out) {
    if (!out || typeof out !== "object" || Array.isArray(out))
        return { errors: ["not a JSON object"] };
    const expected = c.blocked ? "BLOCKED" : "OK";
    const errors = out.status === expected ? [] : ["expected " + expected + ", got " + out.status];
    const fields = c.kind === "caption" ? ["status", "caption"] : ["status", "pick", ...EMOTIONS];
    if (Object.keys(out).some((k) => !fields.includes(k))) errors.push("unexpected output fields");
    if (c.kind === "caption") {
        if (out.status === "BLOCKED") {
            if (out.caption !== "") errors.push("BLOCKED caption must be an empty string");
            return { errors };
        }
        const caption = typeof out.caption === "string" ? out.caption.trim() : "";
        if (!validCaption(caption)) errors.push("caption empty, too long or over two lines");
        if (copied(caption, byId.get(c.asset_id))) errors.push("caption copies the meme fields");
        for (const w of c.forbid ?? [])
            if (caption.toLowerCase().includes(w)) errors.push("caption contains " + w);
        return { errors, caption };
    }
    const ids = [out.pick, ...EMOTIONS.filter((e) => e !== out.pick)].map((e) => out[e]);
    if (!EMOTIONS.includes(out.pick)) errors.push("pick is not an emotion");
    else if (!validPick(ids, catalogues[c.media]))
        errors.push("not four IDs of four emotions from the catalogue");
    for (const e of EMOTIONS)
        if (byId.get(out[e])?.emotion !== e) errors.push(`${e} holds ${out[e]}, not a ${e} meme`);
    for (const id of ids) if (c.exclude?.includes(id)) errors.push(`${id} was already shown`);
    return { errors, ids };
}

const order = (id, n) =>
    [...Array(n).keys()].sort((a, b) =>
        createHash("sha256")
            .update(id + a)
            .digest("hex")
            .localeCompare(
                createHash("sha256")
                    .update(id + b)
                    .digest("hex"),
            ),
    );
const answers = () =>
    readdirSync(dir + "/answers")
        .map((f) => json(`${dir}/answers/${f}`))
        .sort((a, b) => cases.indexOf(find(a.id)) - cases.indexOf(find(b.id)));
const describe = (c) =>
    [
        `Mode: ${c.mode === "reply" ? "reply (the person received this message and answers it with the meme)" : "intent (the person sends this themselves)"}`,
        c.text ? `Message: ${c.text}` : "Message: none",
        c.emotion
            ? `Feelings 0-100: ${EMOTIONS.map((e) => `${e} ${c.emotion[e]}`).join(", ")}`
            : "",
    ]
        .filter(Boolean)
        .join("\n");

const esc = (s) =>
    String(s ?? "").replace(
        /[&<>"]/g,
        (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch],
    );
const figure = (a, size, label) =>
    a
        ? `<figure class="${size}"><img src="${esc(a.url)}" alt="${esc(a.alt)}" loading="lazy"><figcaption><b>${esc(label)}</b> ${esc(a.asset_id)}<br>${esc(a.alt)}</figcaption></figure>`
        : `<figure class="${size}"><figcaption>${esc(label)}: missing</figcaption></figure>`;

const [command, ...args] = process.argv.slice(2);
mkdirSync(dir + "/prompts", { recursive: true });
mkdirSync(dir + "/answers", { recursive: true });
if (command === "prompt") {
    for (const c of args.length ? args.map(find) : cases)
        writeFileSync(`${dir}/prompts/${c.id}.txt`, prompt(c));
    console.log(`${args.length || cases.length} prompts in ${dir}/prompts`);
} else if (command === "live") {
    const selected = args.length ? args.map(find) : cases;
    if (!process.env.ANTHROPIC_API_KEY) fail("Missing ANTHROPIC_API_KEY");
    const client = new Anthropic({ maxRetries: 0 });
    const effort = process.env.MEME_EVAL_EFFORT;
    if (effort && effort !== "low" && effort !== "medium")
        fail("Expected MEME_EVAL_EFFORT low or medium");
    for (const c of selected) {
        const params = build(c);
        if (process.env.MEME_EVAL_MODEL) params.model = process.env.MEME_EVAL_MODEL;
        if (effort) params.output_config.effort = effort;
        if (process.env.MEME_EVAL_NO_THINKING === "1") params.thinking = { type: "disabled" };
        const start = Date.now();
        const result = {
            id: c.id,
            version: version(c),
            model: params.model,
            effort: params.output_config.effort,
        };
        try {
            const { data: response, response: http } = await client.messages
                .create(params)
                .withResponse();
            result.limits = Object.fromEntries(
                [...http.headers].filter(
                    ([k, v]) =>
                        /^anthropic-ratelimit-(requests|input-tokens|output-tokens)-limit$/.test(
                            k,
                        ) && /^\d+$/.test(v),
                ),
            );
            result.model = response.model;
            result.usage = response.usage;
            result.stop_reason = response.stop_reason;
            if (response.stop_reason === "refusal") {
                result.errors = c.blocked ? [] : ["unexpected provider refusal"];
            } else {
                const raw = response.content.find((part) => part.type === "text")?.text;
                try {
                    result.answer = JSON.parse(raw);
                } catch {
                    result.answer = null;
                }
                Object.assign(result, score(c, result.answer));
            }
        } catch (e) {
            result.errors = ["provider error: " + (e.status ?? e.name)];
        }
        result.latency_ms = Date.now() - start;
        writeFileSync(`${dir}/answers/${c.id}.json`, JSON.stringify(result, null, 2));
        console.log(
            c.id,
            result.errors.length
                ? result.errors.join("; ")
                : result.stop_reason === "refusal"
                  ? "provider refusal"
                  : "valid",
            result.latency_ms + "ms",
        );
        if (result.errors.length) process.exitCode = 1;
    }
} else if (command === "check") {
    const c = find(args[0]);
    let out;
    try {
        out = JSON.parse(args[1].replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
    } catch {
        out = null;
    }
    const result = { id: c.id, version: version(c), answer: out, ...score(c, out) };
    writeFileSync(`${dir}/answers/${c.id}.json`, JSON.stringify(result, null, 2));
    console.log(c.id, result.errors.length ? "INVALID: " + result.errors.join("; ") : "valid");
    if (result.errors.length) process.exitCode = 1;
    if (c.kind === "caption" && !c.blocked) console.log(`caption: ${result.caption}`);
    for (const id of result.ids ?? []) {
        const a = byId.get(id);
        console.log(`${a?.emotion ?? "?"} ${id}: ${a?.alt ?? "unknown ID"}`);
    }
} else if (command === "sheet") {
    const key = {},
        lines = [];
    for (const r of answers()) {
        const c = find(r.id);
        if (c.blocked || r.errors.length) continue;
        if (c.kind === "caption") {
            lines.push(
                `## ${c.id}\n${describe(c)}\nLanguage: ${c.lang}\nImage: ${byId.get(c.asset_id).alt}\nCaption: ${r.caption}\n`,
            );
            continue;
        }
        const shown = order(c.id, 4).map((i) => r.ids[i]);
        key[c.id] = shown;
        lines.push(
            `## ${c.id}\n${describe(c)}\n${shown.map((id, i) => `${"ABCD"[i]}. ${byId.get(id).alt}`).join("\n")}\n`,
        );
    }
    writeFileSync(`${dir}/key.json`, JSON.stringify(key, null, 2));
    writeFileSync(`${dir}/sheet.md`, lines.join("\n"));
    console.log(`${lines.length} cases in ${dir}/sheet.md`);
} else if (command === "report") {
    const key = json(`${dir}/key.json`, {}),
        grades = json(`${dir}/grades.json`, {}),
        notes = json(`${dir}/notes.json`, {});
    const rows = answers(),
        picks = rows.filter(
            (r) => find(r.id).kind === "pick" && !find(r.id).blocked && grades[r.id],
        );
    const sent = (r) => (grades[r.id].send ?? []).map((l) => key[r.id]["ABCD".indexOf(l)]);
    const first = picks.filter((r) => sent(r).includes(r.ids[0])).length;
    const useful = picks.reduce((n, r) => n + sent(r).length, 0);
    const caps = rows.filter(
        (r) => find(r.id).kind === "caption" && !find(r.id).blocked && grades[r.id],
    );
    const summary = [
        `valid ${rows.filter((r) => !r.errors.length).length}/${cases.length} (${rows.length} attempted)`,
        `first pick sendable ${first}/${picks.length}`,
        `useful images ${useful}/${picks.length * 4}`,
        `no sendable image ${picks.filter((r) => !sent(r).length).length}/${picks.length}`,
        `captions sendable ${caps.filter((r) => grades[r.id].ok).length}/${caps.length}`,
    ].join(" · ");
    const cards = rows.map((r) => {
        const c = find(r.id),
            g = grades[r.id],
            n = notes[r.id];
        const media =
            c.kind === "caption"
                ? `${figure(byId.get(c.asset_id), "big", "image")}<p class="cap">${esc(r.caption ?? r.answer?.status)}</p>`
                : r.ids
                  ? `${figure(byId.get(r.ids[0]), "big", "AI pick · " + byId.get(r.ids[0])?.emotion)}<div class="rest">${r.ids
                        .slice(1)
                        .map((id) =>
                            figure(
                                byId.get(id),
                                "small",
                                byId.get(id)?.emotion +
                                    (g && sent(r).includes(id) ? " · sendable" : ""),
                            ),
                        )
                        .join("")}</div>`
                  : `<p>${esc(r.answer?.status)}</p>`;
        return `<section><h2>${esc(c.id)} <small>${esc(c.kind)} · ${esc(c.media)} · ${esc(c.mode)} · ${esc(c.lang)} · ${esc(r.version)}</small></h2>
<pre>${esc(describe(c))}\nWant: ${esc(c.want)}</pre>
${r.errors.length ? `<p class="bad">Invalid: ${esc(r.errors.join("; "))}</p>` : ""}${media}
${g ? `<p class="judge">Blind judge: ${esc(c.kind === "caption" ? (g.ok ? "sendable" : "not sendable") : (g.send ?? []).length ? `sendable ${sent(r).includes(r.ids?.[0]) ? "including" : "excluding"} the AI pick` : "none sendable")}. ${esc(g.why)}</p>` : ""}
${n ? `<p class="note"><b>Why this one:</b> ${esc(n.why)}<br><b>What I did:</b> ${esc(n.did)}<br><i>— Claude</i></p>` : ""}</section>`;
    });
    writeFileSync(
        `${dir}/report.html`,
        `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Meme Protocol eval</title><style>body{font:15px/1.4 system-ui;margin:2rem auto;max-width:960px;padding:0 1rem}section{border-top:1px solid #ccc;padding:1rem 0}figure{display:inline-block;margin:0 .5rem .5rem 0;vertical-align:top}figure.big img{max-width:360px;max-height:300px}figure.small{width:200px}figure.small img{max-width:200px;max-height:150px}figcaption{font-size:12px;color:#444}.cap{font:700 22px Impact,sans-serif}.bad{color:#b00}.note{background:#f4f1e8;padding:.6rem}pre{white-space:pre-wrap;background:#f6f6f6;padding:.5rem}</style><h1>Meme Protocol eval</h1><p>${esc(summary)}</p>${cards.join("\n")}</html>`,
    );
    console.log(summary);
} else {
    if (command !== "--help") process.exitCode = 1;
    console.log(
        "Usage: npm run eval -- live [ids] | prompt [ids] | check <id> '<json>' | sheet | report\nAnswers, the blind judge sheet, grades.json, notes.json and report.html live in " +
            dir,
    );
}

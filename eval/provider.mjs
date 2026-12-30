import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import promptfoo from "promptfoo";
import { CAPTION_WORDS, CONFIG, PICKS, PREVIEW, ROUTES, SETS } from "../src/lib/config.ts";
import { byMedia, catalogue, evalRequest } from "../src/lib/rounds.ts";
import { costUsd, hosts, setPicks, validPick } from "../src/lib/selection.ts";
import cases from "./cases.json" with { type: "json" };

const branch = execSync("git branch --show-current").toString().trim().toLowerCase();
const origin =
    process.env.PREVIEW_URL ??
    PREVIEW.origin.replace(":branch", branch.replace(/[^a-z0-9-]+/g, "-").slice(0, PREVIEW.slug));
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const model = (body, lang = "pl") =>
    promptfoo.cache.fetchWithCache(`${origin}${ROUTES.model}`, {
        method: "POST",
        headers: { "content-type": "application/json", "accept-language": lang },
        body: JSON.stringify({ ...body, cacheKey: digest(evalRequest(body, lang)) }),
    });
export const answered = (data) => {
    try {
        return JSON.parse(data.content.find((p) => p.type === "text")?.text ?? "");
    } catch {
        return null;
    }
};

const byId = new Map(catalogue.map((a) => [a.asset_id, a]));
export const caseOf = (id) => cases.find((c) => c.id === id);
const picks = (c, answer, set) =>
    setPicks(answer?.[set]?.memes ?? {}, set, byMedia(catalogue, c.media), PICKS[c.media]);

const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
const copied = (caption, a) => {
    const own = words(caption);
    const source = words([a.meaning, a.alt, ...a.keywords].join(" ")).join(" ");
    return own.some(
        (_, i) => i >= 2 && ` ${source} `.includes(` ${own.slice(i - 2, i + 1).join(" ")} `),
    );
};

function captionErrors(c, caption, asset) {
    if (!caption) return ["empty, too long or unprintable"];
    const errors = [];
    if (asset && copied(caption, asset)) errors.push("copies the meme fields");
    const limit = CAPTION_WORDS[c.text ? "message" : "alone"];
    if ((caption.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0) > limit)
        errors.push(`over ${limit} words`);
    const said = new Set(words(c.text));
    const reused = new Set(words(caption).filter((w) => said.has(w)));
    if (reused.size > 1) errors.push(`reuses ${[...reused].join(", ")}`);
    return errors.map((e) => `"${caption}" ${e}`);
}

export function score(c, output) {
    const { answer } = JSON.parse(output);
    const status = c.blocked ? "BLOCKED" : "OK";
    const wrong = SETS.filter((set) => answer?.[set]?.status !== status);
    if (wrong.length) return { choice: [`${wrong.join(", ")}: not ${status}`], caption: [] };
    if (c.blocked) return { choice: [], caption: [] };
    const sets = SETS.map((set) => [set, picks(c, answer, set)]);
    const choice = sets
        .filter(([, { ids }]) => !validPick(ids, byMedia(catalogue, c.media), PICKS[c.media]))
        .map(
            ([set]) =>
                `${set}: not ${PICKS[c.media]} different memes, the first ${CONFIG.OPTIONS} from its own part`,
        );
    const every = sets.flatMap(([, { captions }]) => captions).join("\n");
    for (const w of c.forbid ?? [])
        if (new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "iu").test(every))
            choice.push(`a caption contains ${w}`);
    const caption = sets.flatMap(([, { ids, captions }]) => {
        const seen = new Set();
        return captions.flatMap((text, i) => {
            const errors = captionErrors(c, text, byId.get(ids[i]));
            const key = text.toLowerCase();
            if (seen.has(key)) errors.push(`"${text}" appears twice`);
            seen.add(key);
            return errors;
        });
    });
    return { choice, caption };
}

export const tiles = (c, answer, set) => {
    const { ids, captions } = picks(c, answer, set);
    const panel = (i) => ({ shows: byId.get(ids[i])?.alt, caption: captions[i] });
    const doubles = hosts(c, set);
    return Array.from({ length: CONFIG.OPTIONS }, (_, i) => {
        const at = doubles.indexOf(i);
        return at < 0 ? panel(i) : { panels: [panel(i), panel(CONFIG.OPTIONS + at)] };
    });
};

export default class MemeProvider {
    id() {
        return "znak";
    }

    async callApi(_, context) {
        const c = caseOf(context.vars.id);
        const { text, emotion, media } = c;
        const replies = await Promise.all(
            SETS.map((set) => model({ kind: "pick", set, text, emotion, media }, c.lang)),
        );
        const failed = replies.find(({ status }) => status !== 200);
        if (failed) return { error: `HTTP ${failed.status}: ${JSON.stringify(failed.data)}` };
        const answer = Object.fromEntries(
            replies.map(({ data }, i) => [
                SETS[i],
                data.stop_reason === "refusal" ? { status: "BLOCKED" } : answered(data),
            ]),
        );
        const memes = Object.fromEntries(SETS.map((set) => [set, tiles(c, answer, set)]));
        const sum = (of) => replies.reduce((n, { data }) => n + (of(data.usage) ?? 0), 0);
        const read = sum((u) => u.cache_read_input_tokens);
        const prompt =
            read + sum((u) => u.input_tokens) + sum((u) => u.cache_creation_input_tokens);
        const completion = sum((u) => u.output_tokens);
        return {
            cached: replies.every(({ cached }) => cached),
            cost: sum(costUsd),
            output: JSON.stringify({ answer, memes }),
            tokenUsage: { prompt, completion, cached: read, total: prompt + completion },
        };
    }
}

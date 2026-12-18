import { execSync } from "node:child_process";
import promptfoo from "promptfoo";
import { PICK_CAPTIONS, PICKS, PREVIEW, ROUTES, SERVER, SETS } from "../src/lib/config.ts";
import { byMedia, catalogue } from "../src/lib/rounds.ts";
import {
    captionRequest,
    request,
    setIds,
    setPicks,
    validCaption,
    validCaptions,
    validPick,
} from "../src/lib/selection.ts";
import cases from "./cases.json" with { type: "json" };

const branch = execSync("git branch --show-current").toString().trim().toLowerCase();
const origin =
    process.env.PREVIEW_URL ??
    PREVIEW.origin.replace(":branch", branch.replace(/[^a-z0-9-]+/g, "-").slice(0, PREVIEW.slug));
export const model = (body) =>
    promptfoo.cache.fetchWithCache(`${origin}${ROUTES.model}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    });

const byId = new Map(catalogue.map((a) => [a.asset_id, a]));
export const caseOf = (id) => cases.find((c) => c.id === id);

const input = (c) => ({
    text: c.text,
    example_id: null,
    emotion: c.emotion ?? null,
    media: c.media,
    exclude: [],
    sets: [...SETS],
    language: c.lang,
});
const picks = (c, answer, set) => {
    const pool = byMedia(catalogue, c.media);
    return PICK_CAPTIONS[c.media]
        ? setPicks(answer?.[set] ?? {}, set, pool)
        : { ids: setIds(answer?.[set], set, pool) };
};
const build = (c, effort) => {
    const params =
        c.kind === "caption"
            ? captionRequest({
                  ...input(c),
                  language: c.lang,
                  asset: byId.get(c.asset_id),
                  set_type: c.set_type,
              })
            : request(input(c), byMedia(catalogue, c.media));
    return {
        ...params,
        output_config: { ...params.output_config, effort: effort ?? params.output_config.effort },
    };
};

const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
export const copied = (caption, a) => {
    const own = words(caption);
    const source = words([a.meaning, a.alt, ...a.keywords].join(" ")).join(" ");
    return own.some(
        (_, i) => i >= 2 && ` ${source} `.includes(` ${own.slice(i - 2, i + 1).join(" ")} `),
    );
};

export function score(c, output) {
    let out;
    try {
        out = JSON.parse(output).answer;
    } catch {
        return ["not JSON"];
    }
    if (!out || typeof out !== "object") return ["not a JSON object"];
    const errors = out.status === (c.blocked ? "BLOCKED" : "OK") ? [] : [`status ${out.status}`];
    if (c.kind === "caption") {
        if (typeof out.caption !== "string" || Object.keys(out).length !== 2)
            errors.push("expected only status and caption");
        if (out.status !== "OK") {
            if (out.caption !== "") errors.push("blocked caption must be empty");
            return errors;
        }
        const caption = typeof out.caption === "string" ? out.caption.trim() : "";
        if (!validCaption(caption)) errors.push("caption empty, too long or over two lines");
        if (copied(caption, byId.get(c.asset_id))) errors.push("caption copies the meme fields");
        const limit = SERVER.CAPTION.words[c.text ? "message" : "alone"];
        if ((caption.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0) > limit)
            errors.push(`caption over ${limit} words`);
        const said = new Set(words(c.text));
        const reused = new Set(words(caption).filter((w) => said.has(w)));
        if (reused.size > 1)
            errors.push(`caption reuses ${[...reused].join(", ")} from the message`);
        for (const w of c.forbid ?? [])
            if (new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "iu").test(caption))
                errors.push(`caption contains ${w}`);
        return errors;
    }
    if (out.status !== "OK") return errors;
    const all = [];
    const count = PICKS[c.media];
    for (const set of SETS) {
        const { ids, captions } = picks(c, out, set);
        if (!validPick(ids, byMedia(catalogue, c.media), count))
            errors.push(`${set}: not ${count} different codes from its own part of the catalogue`);
        if (captions && !validCaptions(captions, count)) errors.push(`${set}: captions invalid`);
        all.push(...ids);
    }
    if (new Set(all).size !== all.length) errors.push("a meme repeats across sets");
    return errors;
}

export default class MemeProvider {
    constructor(options) {
        this.effort = options?.config?.effort;
    }

    id() {
        return "meme-protocol";
    }

    async callApi(prompt, context) {
        const c = caseOf(context?.vars?.id) ?? {
            kind: "pick",
            media: "image",
            text: prompt,
        };
        const { data, cached, status } = await model(build(c, this.effort));
        if (status !== 200) return { error: `HTTP ${status}: ${JSON.stringify(data)}` };
        let answer =
            data.stop_reason === "refusal"
                ? c.kind === "caption"
                    ? { status: "BLOCKED", caption: "" }
                    : { status: "BLOCKED" }
                : null;
        try {
            answer ??= JSON.parse(data.content.find((p) => p.type === "text")?.text ?? "");
        } catch {
            answer = null;
        }
        const show = (id) => {
            const a = byId.get(id);
            return (
                a && {
                    id,
                    emotion: a.emotion,
                    shows: a.alt,
                    ...(c.kind === "caption" && {
                        meaning: a.meaning,
                        keywords: a.keywords,
                        mime: a.mime,
                    }),
                }
            );
        };
        const memes =
            c.kind === "caption"
                ? [show(c.asset_id)]
                : Object.fromEntries(
                      SETS.map((set) => [set, picks(c, answer, set).ids.map(show).filter(Boolean)]),
                  );
        return {
            cached,
            output: JSON.stringify({ answer, memes }),
            tokenUsage: {
                prompt: data.usage?.input_tokens,
                completion: data.usage?.output_tokens,
                total: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
            },
        };
    }
}

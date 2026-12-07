import promptfoo from "promptfoo";
import { EMOTIONS } from "../src/lib/config.ts";
import { byMedia, catalogue } from "../src/lib/rounds.ts";
import { captionRequest, request, validCaption, validPick } from "../src/lib/selection.ts";
import cases from "./cases.json" with { type: "json" };

const byId = new Map(catalogue.map((a) => [a.asset_id, a]));
export const caseOf = (id) => cases.find((c) => c.id === id);

const input = (c) => ({
    mode: c.mode,
    text: c.text,
    example_id: null,
    emotion: c.emotion ?? null,
    media: c.media,
    exclude: c.exclude ?? [],
});
const build = (c) =>
    c.kind === "caption"
        ? captionRequest({ ...input(c), language: c.lang, asset: byId.get(c.asset_id) })
        : request(input(c), byMedia(catalogue, c.media));

const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
export const copied = (caption, a) => {
    const own = words(caption);
    const meme = new Set(words([a.meaning, a.alt, ...a.keywords].join(" ")));
    const overlap = own.filter((w) => meme.has(w)).length;
    return overlap >= 3 && overlap / own.length >= 0.5;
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
    if (out.status !== "OK") return errors;
    if (c.kind === "caption") {
        const caption = typeof out.caption === "string" ? out.caption.trim() : "";
        if (!validCaption(caption)) errors.push("caption empty, too long or over two lines");
        if (copied(caption, byId.get(c.asset_id))) errors.push("caption copies the meme fields");
        for (const w of c.forbid ?? [])
            if (caption.toLowerCase().includes(w)) errors.push(`caption contains ${w}`);
        return errors;
    }
    const ids = [out.pick, ...EMOTIONS.filter((e) => e !== out.pick)].map((e) => out[e]);
    if (!validPick(ids, byMedia(catalogue, c.media)))
        errors.push("not four catalogue IDs of four emotions");
    for (const id of ids) if (c.exclude?.includes(id)) errors.push(`${id} was already shown`);
    return errors;
}

export default class MemeProvider {
    id() {
        return "meme-protocol";
    }

    async callApi(prompt, context) {
        const c = caseOf(context?.vars?.id) ?? {
            kind: "pick",
            mode: "intent",
            media: "image",
            text: prompt,
        };
        const { data, cached, status } = await promptfoo.cache.fetchWithCache(
            "https://api.anthropic.com/v1/messages",
            {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
                    "anthropic-version": "2023-06-01",
                },
                body: JSON.stringify(build(c)),
            },
        );
        if (status !== 200) return { error: `HTTP ${status}: ${JSON.stringify(data)}` };
        let answer = data.stop_reason === "refusal" ? { status: "BLOCKED" } : null;
        try {
            answer ??= JSON.parse(data.content.find((p) => p.type === "text")?.text ?? "");
        } catch {
            answer = null;
        }
        const memes = EMOTIONS.map((e) => byId.get(answer?.[e])).filter(Boolean);
        return {
            cached,
            output: JSON.stringify({
                answer,
                memes: memes.map((a) => ({ id: a.asset_id, emotion: a.emotion, shows: a.alt })),
            }),
            tokenUsage: {
                prompt: data.usage?.input_tokens,
                completion: data.usage?.output_tokens,
                total: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
            },
        };
    }
}

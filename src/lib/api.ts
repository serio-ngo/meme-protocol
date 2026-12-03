import Anthropic from "@anthropic-ai/sdk";
import { CONFIG, MEDIA_KEY, ROUTES } from "./config.ts";
import { choose, createRound, haiku, parseInput } from "./rounds.ts";
import { COPY, preferredLanguage, type Language } from "./translations.ts";
import { workersAi } from "./workers-ai.ts";

async function media(env: Env, key: string, language: Language) {
    const [id, extension] = key.split(".");
    const mime = extension === "png" ? "image/png" : "image/jpeg";
    const active = await env.MEME_DB.prepare(
        "SELECT asset_id FROM assets WHERE asset_id = ? AND mime = ?",
    )
        .bind(id, mime)
        .first();
    const obj = active && (await env.MEME_IMAGES.get(key));
    if (!obj)
        return new Response(COPY[language].errors.missing, {
            status: 404,
            headers: {
                "cache-control": "no-store",
                "content-language": language,
                vary: "Accept-Language",
            },
        });
    const headers = new Headers({ etag: obj.httpEtag });
    obj.writeHttpMetadata(headers);
    headers.set("content-type", mime);
    headers.set("cache-control", "no-store");
    return new Response(obj.body, { headers });
}

export async function api(req: Request, env: Env & { DEV_AI?: Ai }): Promise<Response> {
    const { pathname } = new URL(req.url);
    const language = preferredLanguage(req.headers);
    const { errors } = COPY[language];
    const json = (status: number, body: object, headers: Record<string, string> = {}) =>
        Response.json(body, {
            status,
            headers: {
                "cache-control": "no-store",
                "content-language": language,
                vary: "Accept-Language",
                ...headers,
            },
        });
    const key = pathname.startsWith(ROUTES.media) ? pathname.slice(ROUTES.media.length) : "";
    if (MEDIA_KEY.test(key) && req.method === "GET") return media(env, key, language);
    const route =
        pathname === ROUTES.rounds ? "rounds" : pathname === ROUTES.choices ? "choices" : null;
    if (!route) return json(404, { error: errors.missing });
    if (req.method !== "POST") return json(405, { error: errors.method }, { allow: "POST" });
    if (Number(req.headers.get("content-length")) > CONFIG.BODY_MAX)
        return json(413, { error: errors.bodyTooLong });
    if (route === "rounds") {
        const { success } = await env.RL_ROUNDS.limit({
            key: req.headers.get("cf-connecting-ip") ?? "local",
        });
        if (!success) return json(429, { error: errors.rateLimit }, { "retry-after": "60" });
    }
    let body: unknown;
    const reader = req.body?.getReader();
    try {
        const decoder = new TextDecoder();
        let bytes = 0;
        let raw = "";
        if (reader) {
            for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
                bytes += chunk.value.byteLength;
                if (bytes > CONFIG.BODY_MAX) {
                    void reader.cancel().catch(() => {});
                    return json(413, { error: errors.bodyTooLong });
                }
                raw += decoder.decode(chunk.value, { stream: true });
            }
        }
        body = JSON.parse(raw + decoder.decode());
    } catch {
        return json(400, { error: errors.invalid });
    } finally {
        reader?.releaseLock();
    }
    if (route === "choices") {
        const out = await choose(env.MEME_DB, body, Date.now(), language);
        return json(out.status, out.body);
    }
    const input = parseInput(body, language);
    if ("error" in input) return json(400, input);
    const client =
        !env.DEV_AI && env.ANTHROPIC_API_KEY
            ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0 })
            : null;
    const picker = env.DEV_AI ? workersAi(env.DEV_AI) : haiku(client);
    const model = env.DEV_AI ? CONFIG.EVAL.WORKERS_AI_MODEL : CONFIG.MODEL;
    try {
        return json(200, await createRound(env.MEME_DB, picker, input, Date.now(), model));
    } catch (e) {
        console.log(
            JSON.stringify({
                event: "round_failed",
                reason: e instanceof Error ? e.message : "error",
            }),
        );
        return json(503, { error: errors.unavailable });
    }
}

import Anthropic from "@anthropic-ai/sdk";
import { CONFIG, ROUTES } from "./config.ts";
import { choose, createRound, haiku, parseInput } from "./rounds.ts";
import { COPY, preferredLanguage, type Language } from "./translations.ts";

async function media(env: Env, key: string, language: Language) {
    const obj = await env.MEME_IMAGES.get(key);
    if (!obj) return new Response(COPY[language].errors.missing, { status: 404, headers: { "content-language": language, vary: "Accept-Language" } });
    const headers = new Headers({ "cache-control": `public, max-age=${CONFIG.MEDIA_MAX_AGE}`, etag: obj.httpEtag });
    obj.writeHttpMetadata(headers);
    return new Response(obj.body, { headers });
}

export async function api(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    const language = preferredLanguage(req.headers);
    const { errors } = COPY[language];
    const json = (status: number, body: object, headers: Record<string, string> = {}) =>
        Response.json(body, { status, headers: { "cache-control": "no-store", "content-language": language, vary: "Accept-Language", ...headers } });
    const key = pathname.startsWith(ROUTES.media) ? pathname.slice(ROUTES.media.length) : "";
    if (/^[a-z0-9-]+\.(?:png|jpg)$/.test(key) && req.method === "GET") return media(env, key, language);
    const route = pathname === ROUTES.rounds ? "rounds" : pathname === ROUTES.choices ? "choices" : null;
    if (!route) return json(404, { error: errors.missing });
    if (req.method !== "POST") return json(405, { error: errors.method }, { allow: "POST" });
    if (Number(req.headers.get("content-length")) > CONFIG.BODY_MAX) return json(413, { error: errors.bodyTooLong });
    const raw = await req.text();
    if (raw.length > CONFIG.BODY_MAX) return json(413, { error: errors.bodyTooLong });
    let body: unknown;
    try {
        body = JSON.parse(raw);
    } catch {
        return json(400, { error: errors.invalid });
    }
    if (route === "choices") {
        const out = await choose(env.MEME_DB, body, Date.now(), language);
        return json(out.status, out.body);
    }
    const { success } = await env.RL_ROUNDS.limit({ key: req.headers.get("cf-connecting-ip") ?? "local" });
    if (!success) return json(429, { error: errors.rateLimit }, { "retry-after": "60" });
    const input = parseInput(body, language);
    if ("error" in input) return json(400, input);
    const client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0 }) : null;
    try {
        return json(200, await createRound(env.MEME_DB, haiku(client), input, Date.now(), language));
    } catch (e) {
        console.log(JSON.stringify({ event: "round_failed", reason: e instanceof Error ? e.message : "error" }));
        return json(503, { error: errors.unavailable });
    }
}

import Anthropic from "@anthropic-ai/sdk";
import { CONFIG, ROUTES } from "./config.ts";
import { choose, createRound, haiku, parseInput } from "./rounds.ts";

const json = (status: number, body: object, headers: HeadersInit = {}) =>
    Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

async function media(env: Env, key: string) {
    const obj = await env.MEME_IMAGES.get(key);
    if (!obj) return new Response("Not found", { status: 404 });
    const headers = new Headers({ "cache-control": `public, max-age=${CONFIG.MEDIA_MAX_AGE}`, etag: obj.httpEtag });
    obj.writeHttpMetadata(headers);
    return new Response(obj.body, { headers });
}

export async function api(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    const key = pathname.startsWith(ROUTES.media) ? pathname.slice(ROUTES.media.length) : "";
    if (/^[a-z0-9-]+\.(?:png|jpg)$/.test(key) && req.method === "GET") return media(env, key);
    const route = pathname === ROUTES.rounds ? "rounds" : pathname === ROUTES.choices ? "choices" : null;
    if (!route) return json(404, { error: "Nie znaleziono." });
    if (req.method !== "POST") return json(405, { error: "Niedozwolona metoda." }, { allow: "POST" });
    if (Number(req.headers.get("content-length")) > CONFIG.BODY_MAX) return json(413, { error: "Za dużo tekstu." });
    const raw = await req.text();
    if (raw.length > CONFIG.BODY_MAX) return json(413, { error: "Za dużo tekstu." });
    let body: unknown;
    try {
        body = JSON.parse(raw);
    } catch {
        return json(400, { error: "Nieprawidłowe dane." });
    }
    if (route === "choices") {
        const out = await choose(env.MEME_DB, body);
        return json(out.status, out.body);
    }
    const { success } = await env.RL_ROUNDS.limit({ key: req.headers.get("cf-connecting-ip") ?? "local" });
    if (!success) return json(429, { error: "Za dużo prób naraz. Odczekaj minutę i spróbuj ponownie." }, { "retry-after": "60" });
    const input = parseInput(body);
    if ("error" in input) return json(400, input);
    const client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0 }) : null;
    try {
        return json(200, await createRound(env.MEME_DB, haiku(client), input));
    } catch (e) {
        console.log(JSON.stringify({ event: "round_failed", reason: e instanceof Error ? e.message : "error" }));
        return json(503, { error: "Memy są chwilowo niedostępne. Spróbuj za chwilę." });
    }
}

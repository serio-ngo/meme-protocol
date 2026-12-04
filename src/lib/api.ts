import Anthropic from "@anthropic-ai/sdk";
import { CONFIG, MEDIA_KEY, ROUTES } from "./config.ts";
import { catalogue, choose, createRound, ext, parseInput } from "./rounds.ts";
import { haiku, type Asset } from "./selection.ts";
import { stats } from "./stats.ts";
import { COPY, preferredLanguage, type Language } from "./translations.ts";

async function media(key: string, language: Language, assets: Asset[]) {
    const [id, extension] = key.split(".");
    const asset = assets.find((a) => a.asset_id === id && ext(a.mime) === extension);
    const upstream =
        asset &&
        (await fetch(asset.image_url, {
            cf: {
                cacheEverything: true,
                cacheTtlByStatus: { "200-299": CONFIG.MEDIA_MAX_AGE_S, "300-599": 0 },
            },
        }).catch(() => null));
    if (!asset || !upstream?.ok || !upstream.headers.get("content-type")?.startsWith("image/")) {
        if (asset) {
            void upstream?.body?.cancel();
            console.log(
                JSON.stringify({ event: "media_upstream", id, status: upstream?.status ?? 0 }),
            );
        }
        return new Response(COPY[language].errors.missing, {
            status: 404,
            headers: {
                "cache-control": "no-store",
                "content-language": language,
                vary: "Accept-Language",
            },
        });
    }
    return new Response(upstream.body, {
        headers: {
            "content-type": asset.mime,
            "cache-control": `public, max-age=${CONFIG.MEDIA_MAX_AGE_S}, immutable`,
        },
    });
}

function network(ip: string) {
    if (!ip.includes(":") || ip.includes(".")) return ip;
    const [head = "", tail = ""] = ip.split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const full = ip.includes("::")
        ? [
              ...left,
              ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"),
              ...right,
          ]
        : left;
    return full
        .slice(0, CONFIG.RATE_LIMIT_IPV6_GROUPS)
        .map((part) => part.toLowerCase().padStart(4, "0"))
        .join(":");
}

export async function api(req: Request, env: Env, assets = catalogue): Promise<Response> {
    const { pathname } = new URL(req.url);
    const language = preferredLanguage(req.headers);
    const { errors, flow } = COPY[language];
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
    if (MEDIA_KEY.test(key) && req.method === "GET") return media(key, language, assets);
    if (pathname === ROUTES.stats) {
        if (req.method !== "GET" && req.method !== "HEAD")
            return json(405, { error: errors.invalid }, { allow: "GET, HEAD" });
        const cacheKey = new URL(ROUTES.stats, req.url).href;
        const cache =
            typeof caches === "undefined"
                ? undefined
                : (caches as unknown as { default: Cache }).default;
        const hit = await cache?.match(cacheKey);
        if (hit) return hit;
        const fresh = Response.json(await stats(env.MEME_DB), {
            headers: { "cache-control": `public, max-age=${CONFIG.STATS_MAX_AGE_S}` },
        });
        await cache?.put(cacheKey, fresh.clone());
        return fresh;
    }
    const route =
        pathname === ROUTES.rounds ? "rounds" : pathname === ROUTES.choices ? "choices" : null;
    if (!route) return json(404, { error: errors.missing });
    if (req.method !== "POST") return json(405, { error: errors.invalid }, { allow: "POST" });
    if (Number(req.headers.get("content-length")) > CONFIG.BODY_MAX)
        return json(413, { error: errors.bodyTooLong });
    if (route === "rounds") {
        const { success } = await env.RL_ROUNDS.limit({
            key: network(req.headers.get("cf-connecting-ip") ?? "local"),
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
    const client = env.ANTHROPIC_API_KEY
        ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0 })
        : null;
    try {
        return json(200, await createRound(env.MEME_DB, haiku(client), input, Date.now(), assets));
    } catch (e) {
        console.log(
            JSON.stringify({
                event: "round_failed",
                reason: e instanceof Error ? e.message : "error",
            }),
        );
        return json(503, { error: flow.retry });
    }
}

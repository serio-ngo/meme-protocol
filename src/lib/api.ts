import Anthropic from "@anthropic-ai/sdk";
import { account } from "./account.ts";
import { PREVIEW, RETRIES, ROUTES, SERVER } from "./config.ts";
import {
    activity,
    byMedia,
    catalogue,
    choose,
    createRounds,
    evalRequest,
    parseInput,
    picker,
    save,
} from "./rounds.ts";
import { life, like, make, play } from "./signs.ts";
import { COPY, preferredLanguage } from "./translations.ts";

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
        .slice(0, SERVER.RATE_LIMIT_IPV6_GROUPS)
        .map((part) => part.toLowerCase().padStart(4, "0"))
        .join(":");
}

declare global {
    interface Env {
        PROFILE_KEY?: string;
    }
}

let localSecret: string | undefined;

export const secretOf = (env: Env) =>
    env.ANTHROPIC_API_KEY || (localSecret ??= crypto.randomUUID());

export async function api(req: Request, env: Env, assets = catalogue): Promise<Response> {
    const { hostname, pathname } = new URL(req.url);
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
    const route = (
        [
            "rounds",
            "choices",
            "answers",
            "activity",
            "plays",
            "likes",
            "signs",
            "life",
            "model",
            "account",
        ] as const
    ).find(
        (name) =>
            ROUTES[name] === pathname && (name !== "model" || hostname.endsWith(PREVIEW.host)),
    );
    if (!route) return json(404, { error: errors.missing });
    if (req.method !== "POST") return json(405, { error: errors.invalid }, { allow: "POST" });
    if (route === "account" && !req.headers.get("content-type")?.startsWith("application/json"))
        return json(400, { error: errors.invalid });
    const bodyMax =
        route === "rounds" || route === "likes" || route === "signs"
            ? SERVER.ROUNDS_BODY_MAX
            : route === "model"
              ? SERVER.GRADE.bodyMax
              : route === "account"
                ? SERVER.ACCOUNT.bodyMax
                : SERVER.BODY_MAX;
    if (Number(req.headers.get("content-length")) > bodyMax)
        return json(413, { error: errors.bodyTooLong });
    const limiter =
        route === "signs"
            ? env.RL_SIGNS
            : route === "rounds" || route === "model"
              ? env.RL_ROUNDS
              : env.RL_RECORDS;
    const { success } = await limiter.limit({
        key: network(req.headers.get("cf-connecting-ip") ?? "local"),
    });
    if (!success) return json(429, { error: errors.rateLimit }, { "retry-after": "60" });
    let body: unknown;
    const reader = req.body?.getReader();
    try {
        const decoder = new TextDecoder();
        let bytes = 0;
        let raw = "";
        if (reader) {
            for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
                bytes += chunk.value.byteLength;
                if (bytes > bodyMax) {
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
    const secret = secretOf(env);
    const client = env.ANTHROPIC_API_KEY
        ? new Anthropic({
              apiKey: env.ANTHROPIC_API_KEY,
              maxRetries: RETRIES,
          })
        : null;
    if (route === "model") {
        const params = client && evalRequest(body, language, assets);
        if (!params) return json(400, { error: errors.invalid });
        try {
            return json(200, await client.messages.create(params));
        } catch (e) {
            return json(e instanceof Anthropic.APIError ? (e.status ?? 502) : 502, {
                error: e instanceof Error ? e.message : "error",
            });
        }
    }
    if (route !== "rounds") {
        try {
            if (route === "account") {
                const key =
                    env.PROFILE_KEY ||
                    (["localhost", "127.0.0.1"].includes(hostname) &&
                        (localSecret ??= crypto.randomUUID()));
                if (!key) return json(503, { error: flow.retry });
                const out = await account(
                    env.MEME_DB,
                    body,
                    key,
                    req.headers.get("cookie"),
                    Date.now(),
                    language,
                );
                return json(out.status, out.body, out.cookie ? { "set-cookie": out.cookie } : {});
            }
            const records = {
                choices: choose,
                answers: save,
                activity,
                plays: play,
                likes: like,
                life,
            };
            const out =
                route === "signs"
                    ? await make(client, env.MEME_DB, body, secret, Date.now(), language)
                    : await records[route](env.MEME_DB, body, secret, Date.now(), language);
            return json(out.status, out.body);
        } catch (e) {
            console.log(
                JSON.stringify({
                    event: "record_failed",
                    route,
                    reason: e instanceof Error ? e.message : "error",
                }),
            );
            return json(503, { error: flow.retry });
        }
    }
    const input = parseInput(body, language);
    if ("error" in input) return json(400, input);
    try {
        const left = new AbortController();
        const rounds = createRounds(
            picker(client),
            input,
            secret,
            Date.now(),
            byMedia(assets, input.media),
            left.signal,
        );
        if ((body as { single?: unknown }).single === true) {
            const { top, random } = (await rounds.next()).value!;
            return json(200, { top, random });
        }
        const encoder = new TextEncoder();
        return new Response(
            new ReadableStream({
                async pull(controller) {
                    const { value, done } = await rounds.next().catch((e: unknown) => {
                        console.log(
                            JSON.stringify({
                                event: "round_failed",
                                reason: e instanceof Error ? e.message : "error",
                            }),
                        );
                        throw e;
                    });
                    if (done) controller.close();
                    else
                        controller.enqueue(
                            encoder.encode(`${JSON.stringify({ ...value, top: undefined })}\n`),
                        );
                },
                cancel: () => left.abort(),
            }),
            {
                headers: {
                    "cache-control": "no-store",
                    "content-language": language,
                    "content-type": "application/x-ndjson",
                    vary: "Accept-Language",
                },
            },
        );
    } catch (e) {
        if (e instanceof Error && e.message === "catalogue_exhausted")
            return json(409, { error: errors.invalid });
        console.log(
            JSON.stringify({
                event: "round_failed",
                reason: e instanceof Error ? e.message : "error",
            }),
        );
        return json(503, { error: flow.retry });
    }
}

import { Buffer } from "node:buffer";
import * as v from "valibot";
import { ACCOUNT, DEFAULT_LANGUAGE, REQUEST_TIMEOUT_MS, SERVER } from "./config.ts";
import { merge, type Profile } from "./profile.ts";
import { seal, unseal } from "./rounds.ts";
import { AccountBody } from "./schema.ts";
import { COPY, type Language } from "./translations.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const base64 = (data: ArrayBuffer) => Buffer.from(data).toString("base64url");
const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

async function verify(token: string, nonce: string, audience: string, now: number) {
    const [head = "", payload = "", signature = ""] = token.split(".");
    let header, claims;
    try {
        header = decode(head);
        claims = decode(payload);
    } catch {
        return null;
    }
    if (header?.alg !== "RS256") return null;
    const res = await fetch(SERVER.ACCOUNT.jwks, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error("jwks_failed");
    const { keys } = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
    const jwk = keys.find((key) => key.kid === header.kid);
    if (!jwk) return null;
    const signed = await crypto.subtle.verify(
        RS256,
        await crypto.subtle.importKey("jwk", jwk, RS256, false, ["verify"]),
        Buffer.from(signature, "base64url"),
        bytes(`${head}.${payload}`),
    );
    const valid =
        signed &&
        claims?.iss === SERVER.ACCOUNT.issuer &&
        claims.aud === audience &&
        claims.exp * 1000 > now &&
        claims.nonce === base64(await crypto.subtle.digest("SHA-256", bytes(nonce))) &&
        typeof claims.sub === "string" &&
        claims.sub !== "";
    return valid ? (claims.sub as string) : null;
}

async function identify(sub: string, secret: string) {
    const hmac = { name: "HMAC", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("raw", bytes(secret), hmac, false, ["sign"]);
    return base64(await crypto.subtle.sign("HMAC", key, bytes(`google:${sub}`)));
}

const cookie = (value: string, ms: number) =>
    `${SERVER.ACCOUNT.cookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ms / 1000}`;

type Session = { id: string; born: number; expires: number };

export async function account(
    db: D1Database,
    body: unknown,
    secret: string,
    cookieHeader: string | null,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
    client: string = ACCOUNT.client,
): Promise<{ status: number; body: object; cookie?: string }> {
    const { errors, flow } = COPY[language];
    const parsed = v.safeParse(AccountBody, body);
    if (!parsed.success) return { status: 400, body: { error: errors.invalid } };
    const b = parsed.output;
    const signIn = "token" in b;
    const expired = { status: 401, body: { error: flow.expired } };
    const gone = { status: 410, body: { error: flow.expired }, cookie: cookie("", 0) };

    let id: string;
    let born: number | undefined;
    if (signIn) {
        if (!client) return { status: 503, body: { error: flow.retry } };
        const sub = await verify(b.token, b.nonce, client, now);
        if (!sub) return expired;
        id = await identify(sub, secret);
    } else {
        const value = cookieHeader
            ?.split("; ")
            .find((part) => part.startsWith(`${SERVER.ACCOUNT.cookie}=`))
            ?.slice(SERVER.ACCOUNT.cookie.length + 1);
        const session = await unseal<Session>(value, secret);
        if (!session || !(session.expires > now)) return { ...expired, cookie: cookie("", 0) };
        ({ id, born } = session);
    }

    const write = async (sql: string, ...values: (string | number)[]) =>
        (
            await db
                .prepare(sql)
                .bind(...values)
                .run()
        ).meta.changes;

    if ("remove" in b) {
        const removed = await write("DELETE FROM profiles WHERE id = ? AND born = ?", id, born!);
        return removed ? { status: 200, body: {}, cookie: cookie("", 0) } : gone;
    }

    const row = await db
        .prepare("SELECT born, data FROM profiles WHERE id = ? AND seen >= ?")
        .bind(id, now - SERVER.ACCOUNT.keptMs)
        .first<{ born: number; data: string }>();
    if (!signIn && row?.born !== born) return gone;
    born = row?.born ?? now;
    let profile: Profile = b.profile;
    if (row) {
        const stored = await unseal<Profile>(row.data, secret);
        if (!stored) throw new Error("profile_unreadable");
        profile = merge(stored, profile);
    }
    const data = await seal(profile, secret);
    const changed = signIn
        ? await write(
              "INSERT INTO profiles (id, born, data, seen) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET born = excluded.born, data = excluded.data, seen = excluded.seen",
              id,
              born,
              data,
              now,
          )
        : await write(
              "UPDATE profiles SET data = ?, seen = ? WHERE id = ? AND born = ?",
              data,
              now,
              id,
              born,
          );
    if (!changed) return gone;
    if ("leave" in b && b.leave) return { status: 200, body: { profile }, cookie: cookie("", 0) };
    const session: Session = { id, born, expires: now + SERVER.ACCOUNT.sessionMs };
    return {
        status: 200,
        body: { profile },
        cookie: cookie(await seal(session, secret), SERVER.ACCOUNT.sessionMs),
    };
}

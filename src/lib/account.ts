import { createHash, createHmac } from "node:crypto";
import { createRemoteJWKSet, errors as jose, jwtVerify } from "jose";
import * as v from "valibot";
import { ACCOUNT, DEFAULT_LANGUAGE, SERVER } from "./config.ts";
import { merge, type Profile } from "./profile.ts";
import { seal, unseal } from "./rounds.ts";
import { AccountBody } from "./schema.ts";
import { COPY, type Language } from "./translations.ts";

const keys = createRemoteJWKSet(new URL(SERVER.ACCOUNT.jwks));

async function subject(token: string, nonce: string, now: number) {
    try {
        const { payload } = await jwtVerify(token, keys, {
            algorithms: ["RS256"],
            issuer: SERVER.ACCOUNT.issuer,
            audience: ACCOUNT.client,
            requiredClaims: ["exp"],
            currentDate: new Date(now),
        });
        if (payload.nonce === createHash("sha256").update(nonce).digest("hex")) return payload.sub;
    } catch (e) {
        if (
            !(e instanceof jose.JOSEError) ||
            e.code === "ERR_JOSE_GENERIC" ||
            e.code === "ERR_JWKS_TIMEOUT"
        )
            throw e;
    }
}

const cookie = (value: string, ms: number) =>
    `${SERVER.ACCOUNT.cookie}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ms / 1000}`;
const sent = new RegExp(`(?:^|; )${SERVER.ACCOUNT.cookie}=([^;]*)`);

const SAVE =
    "INSERT INTO profiles (id, born, data, seen) SELECT ?1, ?2, ?3, ?4 WHERE ?5 OR EXISTS (SELECT 1 FROM profiles WHERE id = ?1 AND born = ?2) ON CONFLICT (id) DO UPDATE SET data = excluded.data, seen = excluded.seen RETURNING born";

type Session = { id: string; born: number; expires: number };

export async function account(
    db: D1Database,
    body: unknown,
    secret: string,
    now = Date.now(),
    language: Language = DEFAULT_LANGUAGE,
    cookies: string | null = null,
): Promise<{ status: number; body: object; cookie?: string }> {
    const { errors, flow } = COPY[language];
    const parsed = v.safeParse(AccountBody, body);
    if (!parsed.success) return { status: 400, body: { error: errors.invalid } };
    const b = parsed.output;
    const signIn = "token" in b;
    const ended = (status: 401 | 410) => ({
        status,
        body: { error: flow.expired },
        cookie: cookie("", 0),
    });

    let id: string;
    let born: number | undefined;
    if (signIn) {
        const sub = await subject(b.token, b.nonce, now);
        if (!sub) return ended(401);
        id = createHmac("sha256", secret).update(`google:${sub}`).digest("base64url");
    } else {
        const session = await unseal<Session>(cookies?.match(sent)?.[1], secret);
        if (!session || !(session.expires > now)) return ended(401);
        ({ id, born } = session);
    }

    if ("remove" in b) {
        const { meta } = await db
            .prepare("DELETE FROM profiles WHERE id = ? AND born = ?")
            .bind(id, born!)
            .run();
        return meta.changes ? { status: 200, body: {}, cookie: cookie("", 0) } : ended(410);
    }

    const row = await db
        .prepare("SELECT born, data FROM profiles WHERE id = ?")
        .bind(id)
        .first<{ born: number; data: string }>();
    if (!signIn && row?.born !== born) return ended(410);
    let profile: Profile = b.profile;
    if (row) {
        const stored = await unseal<Profile>(row.data, secret);
        if (!stored) throw new Error("profile_unreadable");
        profile = merge(stored, profile);
    }
    const saved = await db
        .prepare(SAVE)
        .bind(id, row?.born ?? now, await seal(profile, secret), now, Number(signIn))
        .first<{ born: number }>();
    if (!saved) return ended(410);
    if ("leave" in b && b.leave) return { status: 200, body: { profile }, cookie: cookie("", 0) };
    const session: Session = { id, born: saved.born, expires: now + SERVER.ACCOUNT.sessionMs };
    return {
        status: 200,
        body: { profile },
        cookie: cookie(await seal(session, secret), SERVER.ACCOUNT.sessionMs),
    };
}

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test, type TestContext } from "node:test";
import { account } from "../src/lib/account.ts";
import { api } from "../src/lib/api.ts";
import { ACCOUNT, CONFIG, HISTORY_MAX, ROUTES, SERVER } from "../src/lib/config.ts";
import { merge, type Profile } from "../src/lib/profile.ts";
import { today } from "../src/lib/signs.ts";
import { COPY } from "../src/lib/translations.ts";
import { d1 } from "./d1.ts";

const SECRET = "test-secret";
const NOW = Date.parse("2027-01-01T12:00:00Z");
const NONCE = "0b9f3c52-6c1d-4f0e-9d59-0a5a8c0c2f11";
const SUB = "1234567890";
const { flow } = COPY.pl;

const RSA = {
    name: "RSASSA-PKCS1-v1_5",
    hash: "SHA-256",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
};
const pair = () => crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
const [google, forger] = [await pair(), await pair()];
const jwk = { ...(await crypto.subtle.exportKey("jwk", google.publicKey)), kid: "k1" };
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const b64 = (data: string | ArrayBuffer) => Buffer.from(data as ArrayBuffer).toString("base64url");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const token = async (own: object = {}, signer = google) => {
    const claims = {
        iss: SERVER.ACCOUNT.issuer,
        aud: ACCOUNT.client,
        exp: NOW / 1000 + 60,
        nonce: hash(NONCE),
        sub: SUB,
        ...own,
    };
    const head = b64(JSON.stringify({ alg: "RS256", kid: "k1" }));
    const data = `${head}.${b64(JSON.stringify(claims))}`;
    const signed = new TextEncoder().encode(data);
    return `${data}.${b64(await crypto.subtle.sign(RSA, signer.privateKey, signed))}`;
};

const person = (own: Partial<Profile> = {}): Profile => ({
    user: "Zdzisiek",
    answer: null,
    changed: 1,
    answered: 0,
    log: [{ at: 1, what: "like", name: "Trzepak" }],
    ...own,
});
const call = (db: D1Database, body: unknown, cookie: string | null = null, now = NOW) =>
    account(db, body, SECRET, now, "pl", cookie);
const signIn = async (db: D1Database, profile = person(), now = NOW) =>
    call(db, { token: await token(), nonce: NONCE, profile }, null, now);
const pairOf = (cookie = "") => cookie.split(";")[0]!;
const profileOf = (res: { body: object }) => (res.body as { profile: Profile }).profile;
const cleared = `${SERVER.ACCOUNT.cookie}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const signedOut = { status: 401, body: { error: flow.expired }, cookie: cleared };
const stored = (db: ReturnType<typeof d1>) => db.rows("SELECT * FROM profiles");
const fresh = async (t: TestContext, profile = person()) => {
    const db = d1(t);
    const res = await signIn(db, profile);
    return { db, cookie: pairOf(res.cookie) };
};

test("a bad token is refused and writes nothing", async (t) => {
    const db = d1(t);
    const before = db.changes();
    const bad = [
        ["forged signature", await token({}, forger)],
        ["expired", await token({ exp: NOW / 1000 })],
        ["wrong audience", await token({ aud: "other" })],
        ["wrong issuer", await token({ iss: "https://evil.test" })],
        ["wrong nonce", await token({ nonce: hash("other") })],
    ];
    for (const [why, value] of bad) {
        const res = await call(db, { token: value, nonce: NONCE, profile: person() });
        assert.deepEqual(res, signedOut, why);
    }
    assert.equal(db.changes(), before);
});

test("sign-in stores one unreadable row and sets the session cookie", async (t) => {
    const db = d1(t);
    const res = await signIn(db);
    assert.deepEqual(res.body, { profile: person() });
    const rows = stored(db);
    assert.equal(rows.length, 1);
    assert.doesNotMatch(JSON.stringify(rows), new RegExp(`${SUB}|Zdzisiek|Trzepak`));
    assert.match(
        res.cookie!,
        new RegExp(
            `^${SERVER.ACCOUNT.cookie}=[\\w-]+\\.[\\w-]+; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SERVER.ACCOUNT.sessionMs / 1000}$`,
        ),
    );
});

test("a second device merges with each entry once", async (t) => {
    const { db } = await fresh(t);
    const own = { at: 2, what: "like", name: "Walkman" } as const;
    const res = await signIn(db, person({ log: [...person().log, own] }));
    assert.deepEqual(profileOf(res).log, [...person().log, own]);
    assert.equal(stored(db).length, 1);
});

test("sync updates one row, sign-out saves and clears, remove is final", async (t) => {
    const { db, cookie } = await fresh(t);
    const synced = await call(db, { profile: person({ user: "Nowy", changed: 2 }) }, cookie);
    assert.equal(synced.status, 200);
    assert.match(synced.cookie!, new RegExp(`^${SERVER.ACCOUNT.cookie}=[\\w-]+\\.`));
    let before = db.changes();
    await call(db, { profile: person() }, cookie, NOW + 1);
    assert.equal(db.changes() - before, 1);

    const like = { at: 3, what: "like", name: "Yeti" } as const;
    const left = await call(db, { profile: person({ log: [like] }), leave: true }, cookie);
    assert.equal(left.cookie, cleared);
    assert.equal(profileOf(left).user, "Nowy");
    assert.equal(profileOf(await signIn(db)).log.length, 2);

    const removed = await call(db, { remove: true }, cookie);
    assert.deepEqual(removed, { status: 200, body: {}, cookie: cleared });
    assert.equal(stored(db).length, 0);
    before = db.changes();
    const gone = { ...signedOut, status: 410 };
    const late = [{ profile: person() }, { profile: person(), leave: true }, { remove: true }];
    for (const body of late) assert.deepEqual(await call(db, body, cookie), gone);
    assert.equal(db.changes(), before);

    await signIn(db, person({ user: "", log: [] }), NOW + 5);
    for (const body of late) assert.deepEqual(await call(db, body, cookie), gone);
    assert.deepEqual(profileOf(await signIn(db, person({ user: "", log: [] }))).log, []);
});

test("no session, a forged one or an expired one is signed out", async (t) => {
    const { db, cookie } = await fresh(t);
    const before = db.changes();
    for (const [value, now] of [
        [null, NOW],
        [`${SERVER.ACCOUNT.cookie}=a.b`, NOW],
        [cookie, NOW + SERVER.ACCOUNT.sessionMs],
    ] as const)
        assert.deepEqual(await call(db, { profile: person() }, value, now), signedOut);
    assert.equal(db.changes(), before);
});

test("a row unused for 24 months goes when anyone opens the game", async (t) => {
    const { db } = await fresh(t);
    await today(db, SECRET, NOW + SERVER.ACCOUNT.keptMs);
    assert.equal(stored(db).length, 1);
    await today(db, SECRET, NOW + SERVER.ACCOUNT.keptMs + 1);
    assert.equal(stored(db).length, 0);
});

test("a full history drops the oldest clicks and keeps every game", () => {
    const game = { at: 1, what: "game", name: "Yeti", from: 1, to: 2, hit: true, off: 0 } as const;
    const clicks = Array.from({ length: HISTORY_MAX }, (_, i) => ({
        at: i + 2,
        what: "copyLink" as const,
        media: "gif" as const,
    }));
    const { log } = merge(person({ log: [game] }), person({ log: clicks }));
    assert.equal(log.length, HISTORY_MAX);
    assert.deepEqual(log.slice(0, 2), [game, clicks[1]]);
});

test("an unreadable row is never overwritten", async (t) => {
    const { db, cookie } = await fresh(t);
    await db.prepare("UPDATE profiles SET data = 'broken'").run();
    await assert.rejects(call(db, { profile: person() }, cookie));
    await assert.rejects(signIn(db));
    assert.equal(stored(db)[0]!.data, "broken");
});

test("a withdrawn answer stays withdrawn against a stale device", async (t) => {
    const old = person({ answer: CONFIG.ATYPICAL[0], changed: 10, answered: 10 });
    const { db, cookie } = await fresh(t, old);
    await call(db, { profile: { ...old, answer: null, answered: 20 } }, cookie);
    const renamed = { ...old, user: "Nowy", changed: 30 };
    const res = await call(db, { profile: renamed }, cookie);
    assert.equal(profileOf(res).answer, null);
    assert.equal(profileOf(res).user, "Nowy");
});

const interrupted = (db: D1Database, between: () => Promise<{ status: number }>) => {
    let read = false;
    const prepare = (sql: string) => {
        const statement = db.prepare(sql);
        if (read || !sql.startsWith("SELECT")) return statement;
        read = true;
        const first = async (id: string) => {
            const row = await statement.bind(id).first();
            assert.equal((await between()).status, 200);
            return row;
        };
        return { bind: (id: string) => ({ first: () => first(id) }) };
    };
    return { prepare } as unknown as D1Database;
};

test("a save between another device's read and write is not overwritten", async (t) => {
    const old = person({ answer: CONFIG.ATYPICAL[0], changed: 10, answered: 10 });
    const { db, cookie } = await fresh(t, old);
    const withdrawn = { ...old, answer: null, answered: 20 };
    const slow = interrupted(db, () => call(db, { profile: withdrawn, leave: true }, cookie));
    assert.equal((await call(slow, { profile: old }, cookie)).status, 200);
    assert.equal(profileOf(await call(db, { profile: old }, cookie)).answer, null);
});

test("a profile deleted while another device signs in does not come back", async (t) => {
    const { db, cookie } = await fresh(t);
    const own = person({ log: [] });
    const res = await signIn(
        interrupted(db, () => call(db, { remove: true }, cookie)),
        own,
    );
    assert.deepEqual(profileOf(res), own);
});

test("the API guards the route and carries a full history", async (t) => {
    const db = d1(t);
    const allow = { limit: async () => ({ success: true }) };
    const env = { MEME_DB: db, ANTHROPIC_API_KEY: "", RL_RECORDS: allow } as unknown as Env;
    const post = (e: Env, body: unknown, headers: Record<string, string> = {}) =>
        api(
            new Request(`https://meme.test${ROUTES.account}`, {
                method: "POST",
                headers: { "content-type": "application/json", ...headers },
                body: JSON.stringify(body),
            }),
            e,
        );
    assert.equal((await post(env, { remove: true })).status, 503);
    const keyed = { ...env, PROFILE_KEY: SECRET };
    const plain = await post(keyed, { remove: true }, { "content-type": "text/plain" });
    assert.equal(plain.status, 400);

    const now = Date.now();
    const name = "ł".repeat(SERVER.SIGN.name.max);
    const game = { what: "game", name, from: 1983, to: 1990, hit: false, off: 10 } as const;
    const full = person({
        log: Array.from({ length: HISTORY_MAX }, (_, i) => ({ at: now + i, ...game })),
    });
    const exp = Math.floor(now / 1000) + 60;
    const first = await call(
        db,
        { token: await token({ exp }), nonce: NONCE, profile: person({ log: [] }) },
        null,
        now,
    );
    const res = await post(keyed, { profile: full }, { cookie: pairOf(first.cookie) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("set-cookie")!, new RegExp(`^${SERVER.ACCOUNT.cookie}=`));
    assert.deepEqual(((await res.json()) as { profile: Profile }).profile, full);
});

import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { account } from "../src/lib/account.ts";
import { api } from "../src/lib/api.ts";
import { CONFIG, HISTORY_MAX, ROUTES, SERVER } from "../src/lib/config.ts";
import { merge, type Profile } from "../src/lib/profile.ts";
import { today } from "../src/lib/signs.ts";
import { COPY } from "../src/lib/translations.ts";
import { d1 } from "./d1.ts";

const SECRET = "test-secret";
const CLIENT = "client-id";
const NOW = Date.parse("2027-01-01T12:00:00Z");
const NONCE = "raw-nonce";
const SUB = "1234567890";
const { errors, flow } = COPY.pl;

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
const hash = async (text: string) =>
    b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const token = async (own: object = {}, signer = google, alg = "RS256") => {
    const claims = {
        iss: SERVER.ACCOUNT.issuer,
        aud: CLIENT,
        exp: NOW / 1000 + 60,
        nonce: await hash(NONCE),
        sub: SUB,
        ...own,
    };
    const data = `${b64(JSON.stringify({ alg, kid: "k1" }))}.${b64(JSON.stringify(claims))}`;
    const signature =
        alg === "none"
            ? ""
            : b64(await crypto.subtle.sign(RSA, signer.privateKey, new TextEncoder().encode(data)));
    return `${data}.${signature}`;
};

const person = (own: Partial<Profile> = {}): Profile => ({
    user: "Zdzisiek",
    answer: null,
    changed: 1,
    log: [{ at: 1, what: "like", name: "Trzepak" }],
    ...own,
});
const call = (
    db: D1Database,
    body: unknown,
    cookie: string | null = null,
    now = NOW,
    client = CLIENT,
) => account(db, body, SECRET, cookie, now, "pl", client);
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
        ["alg none", await token({}, google, "none")],
        ["expired", await token({ exp: NOW / 1000 })],
        ["wrong audience", await token({ aud: "other" })],
        ["wrong issuer", await token({ iss: "https://evil.test" })],
        ["wrong nonce", await token({ nonce: await hash("other") })],
        ["no subject", await token({ sub: "" })],
        ["garbage", "a.b.c"],
    ];
    for (const [why, value] of bad) {
        const res = await call(db, { token: value, nonce: NONCE, profile: person() });
        assert.deepEqual(res, { status: 401, body: { error: flow.expired } }, why);
    }
    assert.equal(db.changes(), before);
});

test("invalid body and a missing client are refused", async (t) => {
    const db = d1(t);
    const before = db.changes();
    assert.deepEqual(await call(db, {}), { status: 400, body: { error: errors.invalid } });
    const body = { token: await token(), nonce: NONCE, profile: person() };
    assert.equal((await call(db, body, null, NOW, "")).status, 503);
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

test("a row unused for 24 months is not read and goes when anyone opens the game", async (t) => {
    const { db, cookie } = await fresh(t);
    const later = NOW + SERVER.ACCOUNT.keptMs + 1;
    await today(db, SECRET, later - 1);
    assert.equal(stored(db).length, 1);
    const exp = later / 1000 + 60;
    const own = { token: await token({ exp }), nonce: NONCE, profile: person({ log: [] }) };
    assert.deepEqual(profileOf(await call(db, own, null, later)).log, []);
    assert.equal((await call(db, { profile: person() }, cookie)).status, 410);
    await today(db, SECRET, later + SERVER.ACCOUNT.keptMs + 1);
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

test("a withdrawn answer stays withdrawn against a stale legacy device", async (t) => {
    const legacy = person({ answer: CONFIG.ATYPICAL[0], changed: 10 });
    const { db, cookie } = await fresh(t, legacy);
    await call(db, { profile: { ...legacy, answer: null, answered: 20 } }, cookie);
    const renamed = { ...legacy, user: "Nowy", changed: 30, answered: 10 };
    for (const device of [legacy, renamed]) {
        const res = await call(db, { profile: device }, cookie);
        assert.equal(profileOf(res).answer, null);
    }
    assert.equal(profileOf(await signIn(db, renamed)).user, "Nowy");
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
    assert.deepEqual(((await res.json()) as { profile: Profile }).profile, {
        ...full,
        answered: 1,
    });
});

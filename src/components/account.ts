import { ACCOUNT, ACCOUNT_URL, PREF } from "../lib/config.ts";
import { remember, stored } from "../lib/preferences.ts";
import { merge, profile, write, type Profile } from "../lib/profile.ts";
import { post } from "./flow-browser.ts";

const syncedAt = () => stored(PREF.account);

export type Result = boolean | "expired";

export const signedIn = () => syncedAt() !== null;

const keep = (cloud: Profile, sentAt: number) =>
    write(merge(profile(), cloud)) && remember(PREF.account, String(sentAt));

const clear = () => {
    for (const key of [PREF.account, PREF.profile, PREF.times]) remember(key, null);
};

async function send(
    body: object,
    done: (cloud: Profile, sentAt: number) => boolean | void,
    keepalive?: boolean,
): Promise<Result> {
    const sentAt = Date.now();
    const { status, data } = await post(ACCOUNT_URL, body, undefined, keepalive);
    if (status === 200) return done(data.profile as Profile, sentAt) !== false;
    if (status === 410) clear();
    if (status !== 401) return status === 410;
    remember(PREF.account, null);
    return "expired";
}

let syncing: Promise<Result> | undefined;

export function sync() {
    if (!signedIn()) return Promise.resolve(true);
    const body = { profile: profile() };
    const small = new Blob([JSON.stringify(body)]).size < ACCOUNT.keepaliveMax;
    syncing ??= send(body, (cloud, at) => !signedIn() || keep(cloud, at), small)
        .catch(() => false)
        .finally(() => (syncing = undefined));
    return syncing;
}

function unsent() {
    const { changed, answered, log } = profile();
    return Math.max(changed, answered, log.at(-1)?.at ?? 0) > Number(syncedAt());
}

const leaving = () => {
    if (document.visibilityState === "hidden" && unsent()) void sync();
};

export function start() {
    document.addEventListener("visibilitychange", leaving);
    if (unsent() || Date.now() - Number(syncedAt()) > ACCOUNT.staleMs) void sync();
}

export async function signIn() {
    const state = crypto.randomUUID();
    const nonce = crypto.randomUUID();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
    sessionStorage.setItem(ACCOUNT.handshake, JSON.stringify({ state, nonce }));
    const query = new URLSearchParams({
        client_id: ACCOUNT.client,
        redirect_uri: location.origin + location.pathname,
        response_type: "id_token",
        response_mode: "fragment",
        scope: "openid",
        state,
        nonce: Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(""),
        prompt: "select_account",
    });
    location.assign(`${ACCOUNT.authorize}?${query}`);
}

export async function returned() {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const token = fragment.get("id_token");
    const error = fragment.get("error");
    if (!token && !error) return;
    history.replaceState(history.state, "", location.pathname + location.search);
    const kept = JSON.parse(sessionStorage.getItem(ACCOUNT.handshake) ?? "null") as {
        state: string;
        nonce: string;
    } | null;
    sessionStorage.removeItem(ACCOUNT.handshake);
    if (error === "access_denied") return;
    if (!token || !kept || fragment.get("state") !== kept.state) return false;
    return send({ token, nonce: kept.nonce, profile: profile() }, keep);
}

async function end(body: object, signed: boolean): Promise<Result> {
    await syncing;
    if (signedIn()) return send(body, clear);
    if (signed) return "expired";
    clear();
    return true;
}

export const leave = () => end({ profile: profile(), leave: true }, true);
export const remove = () => end({ remove: true }, signedIn());

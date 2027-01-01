import { ACCOUNT, ACCOUNT_URL, PREF } from "../lib/config.ts";
import { remember, stored } from "../lib/preferences.ts";
import { merge, profile, write, type Profile } from "../lib/profile.ts";
import { post } from "./flow-browser.ts";

const syncedAt = () => stored(PREF.account);

export type Result = boolean | "expired";

export const signedIn = () => syncedAt() !== null;

const forget = (...keys: string[]) => {
    for (const key of keys) remember(key, null);
};

const keep = (cloud: unknown, sentAt: number) => {
    if (write(merge(profile(), cloud as Profile))) remember(PREF.account, String(sentAt));
};

const clear = () => forget(PREF.account, PREF.profile, PREF.times);

function ended(status: number): Result {
    if (status === 410) clear();
    if (status === 401) forget(PREF.account);
    return status === 401 ? "expired" : status === 200 || status === 410;
}

let syncing: Promise<Result> | undefined;

async function send() {
    const sentAt = Date.now();
    const body = { profile: profile() };
    const small = new Blob([JSON.stringify(body)]).size < ACCOUNT.keepaliveMax;
    const { status, data } = await post(ACCOUNT_URL, body, undefined, small);
    if (status === 200 && signedIn()) keep(data.profile, sentAt);
    return ended(status);
}

export function sync() {
    if (!signedIn()) return Promise.resolve(true);
    syncing ??= send()
        .catch(() => false)
        .finally(() => (syncing = undefined));
    return syncing;
}

function unsent() {
    const { changed, answered = 0, log } = profile();
    return Math.max(changed, answered, log.at(-1)?.at ?? 0) > Number(syncedAt());
}

const leaving = () => {
    if (document.visibilityState === "hidden" && unsent()) void sync();
};

export function start() {
    document.addEventListener("visibilitychange", leaving);
    if (unsent() || Date.now() - Number(syncedAt()) > ACCOUNT.staleMs) void sync();
}

const base64url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function signIn(client: string) {
    const state = random();
    const nonce = random();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
    sessionStorage.setItem(ACCOUNT.handshake, JSON.stringify({ state, nonce }));
    const query = new URLSearchParams({
        client_id: client,
        redirect_uri: location.origin + location.pathname,
        response_type: "id_token",
        response_mode: "fragment",
        scope: "openid",
        state,
        nonce: base64url(new Uint8Array(digest)),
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
    const sentAt = Date.now();
    const body = { token, nonce: kept.nonce, profile: profile() };
    const { status, data } = await post(ACCOUNT_URL, body);
    if (status !== 200) return false;
    keep(data.profile, sentAt);
    return signedIn();
}

async function end(body: object) {
    await syncing;
    const result = signedIn() ? ended((await post(ACCOUNT_URL, body)).status) : true;
    if (result === true) clear();
    return result;
}

export const leave = () => end({ profile: profile(), leave: true });
export const remove = () => end({ remove: true });

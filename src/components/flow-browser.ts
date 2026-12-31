import { CLIENT_TIMEOUT_MS, CONFIG } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { Stats } from "../lib/chart-data.ts";

export function setSource(link: HTMLAnchorElement, url: string, label: string) {
    link.href = url;
    link.textContent = link.origin === CONFIG.GIPHY.origin ? CONFIG.GIPHY.mark : link.hostname;
    link.ariaLabel = `${label}: ${link.textContent}`;
}

type Data = Record<string, unknown>;

export const isData = (value: unknown): value is Data =>
    typeof value === "object" && value !== null && !Array.isArray(value);

export const str = (value: unknown) => (typeof value === "string" ? value : undefined);

const isOption = (value: unknown): value is Option =>
    isData(value) &&
    ["asset_id", "url", "alt", "mime", "caption"].every((key) => typeof value[key] === "string") &&
    (value.join === undefined || isOption(value.join));

export const roundOptions = (value: unknown) =>
    Array.isArray(value) && value.length === CONFIG.OPTIONS && value.every(isOption)
        ? value
        : undefined;

export const isStats = (value: unknown): value is Stats => isData(value) && isData(value.groups);

type Action = { label: string; run: () => void };
type Icon = "clock" | "restart";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function query<T extends HTMLElement = HTMLElement>(
    root: HTMLElement | DocumentFragment,
    selector: string,
) {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(selector);
    return found;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let sticky = false;
let shown = 0;

function later() {
    clearTimeout(timer);
    if (!sticky) timer = setTimeout(hide, CONFIG.SNACKBAR_MS);
}

const clearNotice = () => {
    $("snackbar-status").textContent = $("snackbar-alert").textContent = "";
};

export function hide() {
    clearTimeout(timer);
    shown++;
    $("snackbar").classList.remove("open", "error");
    clearNotice();
    $("snackbar-button").hidden = true;
}

export function notify(text: string, error = false, action?: Action, icon?: Icon, keep = error) {
    const bar = $("snackbar");
    const button = $<HTMLButtonElement>("snackbar-button");
    if (!error && bar.classList.contains("error")) return;
    clearTimeout(timer);
    bar.classList.toggle("error", error);
    bar.dataset.icon = icon ?? (error ? "bad" : "ok");
    clearNotice();
    const current = ++shown;
    requestAnimationFrame(() => {
        if (current === shown) $(error ? "snackbar-alert" : "snackbar-status").textContent = text;
    });
    button.hidden = !action;
    if (action) {
        button.textContent = action.label;
        button.onclick = () => {
            hide();
            action.run();
        };
    }
    bar.classList.add("open");
    sticky = keep;
    if (!bar.dataset.bound) {
        bar.dataset.bound = "true";
        bar.addEventListener("focusin", () => clearTimeout(timer));
        bar.addEventListener("focusout", later);
    }
    if (!bar.contains(document.activeElement)) later();
}

export function setError(field: "text" | "form", msg: string, action?: Action, icon?: Icon) {
    if (field !== "form") $(field).ariaInvalid = "true";
    notify(msg, true, action, icon);
}

export function clearErrors() {
    $("text").ariaInvalid = null;
    if ($("snackbar").classList.contains("error")) hide();
}

const send = (path: string, body: object, signal: AbortSignal, keepalive?: boolean) =>
    fetch(path, {
        method: "POST",
        keepalive,
        signal,
        headers: {
            "content-type": "application/json",
            "accept-language": document.documentElement.lang,
        },
        body: JSON.stringify(body),
    });

const asData = (value: unknown): Data => (isData(value) ? value : {});

export async function post(
    path: string,
    body: object,
    signal?: AbortSignal,
    keepalive?: boolean,
    timeoutMs: number = CLIENT_TIMEOUT_MS,
): Promise<{ status: number; data: Data }> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const res = await send(
        path,
        body,
        signal ? AbortSignal.any([timeout, signal]) : timeout,
        keepalive,
    );
    return { status: res.status, data: asData(await res.json().catch(() => ({}))) };
}

export async function postLines(
    path: string,
    body: object,
    signal: AbortSignal,
    onLine: (line: Data) => void,
): Promise<{ status: number; data: Data }> {
    const timeout = AbortSignal.timeout(CLIENT_TIMEOUT_MS);
    const res = await send(path, body, AbortSignal.any([timeout, signal]));
    if (res.status !== 200 || !res.body)
        return { status: res.status, data: asData(await res.json().catch(() => ({}))) };
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    try {
        for (let chunk = await reader.read(); ; chunk = await reader.read()) {
            rest += decoder.decode(chunk.value, { stream: !chunk.done });
            const lines = rest.split("\n");
            rest = chunk.done ? "" : (lines.pop() ?? "");
            for (const line of lines) if (line) onLine(asData(JSON.parse(line)));
            if (chunk.done) return { status: 200, data: {} };
        }
    } catch (error) {
        void reader.cancel().catch(() => {});
        throw error;
    } finally {
        reader.releaseLock();
    }
}

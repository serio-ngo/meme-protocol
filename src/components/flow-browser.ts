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
    ["asset_id", "url", "alt", "mime"].every((key) => typeof value[key] === "string");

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

export async function post(
    path: string,
    body: object,
    signal?: AbortSignal,
    keepalive?: boolean,
): Promise<{ status: number; data: Data }> {
    const timeout = AbortSignal.timeout(CLIENT_TIMEOUT_MS);
    const res = await fetch(path, {
        method: "POST",
        keepalive,
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
        headers: {
            "content-type": "application/json",
            "accept-language": document.documentElement.lang,
        },
        body: JSON.stringify(body),
    });
    const data: unknown = await res.json().catch(() => ({}));
    return { status: res.status, data: isData(data) ? data : {} };
}

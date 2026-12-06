import { CONFIG } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";

export type Stats = {
    rounds: number;
    votes: number;
    answers: Record<string, number | null>;
    different: number | null;
    differentBy: Record<string, number | null>;
};

export function setSource(link: HTMLAnchorElement, url: string, label: string) {
    const { hostname, origin } = new URL(url);
    link.href = url;
    const giphy = origin === CONFIG.GIPHY.origin;
    link.textContent = giphy ? CONFIG.GIPHY.mark : hostname;
    link.classList.toggle("giphy", giphy);
    link.setAttribute("aria-label", `${label}: ${link.textContent}`);
}

type ResponseData = {
    error?: string;
    field?: string;
    token?: string;
    options?: Option[];
    ai_pick?: string;
    receipt?: string;
    stats?: Stats;
};

type Action = { label: string; run: () => void };
type Icon = "clock" | "restart";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export const statText = (value: number | null | undefined, language: string, share: boolean) =>
    value == null
        ? "—"
        : new Intl.NumberFormat(language, share ? { style: "percent" } : {}).format(
              share ? value / 100 : value,
          );

let timer: ReturnType<typeof setTimeout> | undefined;
let sticky = false;
let shown = 0;

function later() {
    clearTimeout(timer);
    if (!sticky) timer = setTimeout(hide, CONFIG.SNACKBAR_MS);
}

export function hide() {
    clearTimeout(timer);
    shown++;
    $("snackbar").classList.remove("open", "error");
    $("snackbar-status").textContent = $("snackbar-alert").textContent = "";
    $("snackbar-button").hidden = true;
}

export function notify(text: string, error = false, action?: Action, icon?: Icon) {
    const bar = $("snackbar");
    const button = $<HTMLButtonElement>("snackbar-button");
    if (!error && bar.classList.contains("error")) return;
    clearTimeout(timer);
    bar.classList.toggle("error", error);
    bar.dataset.icon = icon ?? (error ? "bad" : "ok");
    $("snackbar-status").textContent = $("snackbar-alert").textContent = "";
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
    sticky = error;
    if (!bar.dataset.bound) {
        bar.dataset.bound = "true";
        bar.addEventListener("focusin", () => clearTimeout(timer));
        bar.addEventListener("focusout", later);
    }
    if (!bar.contains(document.activeElement)) later();
}

export function setError(field: "text" | "form", msg: string, action?: Action, icon?: Icon) {
    if (field !== "form") $(field).setAttribute("aria-invalid", "true");
    notify(msg, true, action, icon);
}

export function clearErrors() {
    $("text").removeAttribute("aria-invalid");
    if ($("snackbar").classList.contains("error")) hide();
}

export async function post(path: string, body: object) {
    const res = await fetch(path, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "accept-language": document.documentElement.lang,
        },
        body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as ResponseData;
    return { status: res.status, data };
}

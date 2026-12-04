import type { Option } from "../lib/rounds.ts";

type ResponseData = {
    error?: string;
    field?: string;
    token?: string;
    options?: Option[];
    ai_pick?: string;
    receipt?: string;
    stats?: Record<string, number | null | Record<string, number | null>>;
};

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export const setError = (field: string, msg: string) => {
    $(`${field}-error`).textContent = msg;
};
export const clearErrors = () =>
    ["text", "reaction", "form", "choice"].forEach((f) => setError(f, ""));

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

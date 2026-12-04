import { CONFIG } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";

type ResponseData = {
    error?: string;
    field?: string;
    token?: string;
    options?: Option[];
    human_pick?: string;
    ai_pick?: string;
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

type Recognition = {
    lang: string;
    onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onend: (() => void) | null;
    start(): void;
    stop(): void;
};
type Speech = { SpeechRecognition?: new () => Recognition };

export const speechRecognition = (w: object, enabled: boolean = CONFIG.DICTATION) =>
    (enabled &&
        ((w as Speech).SpeechRecognition ??
            (w as { webkitSpeechRecognition?: Speech["SpeechRecognition"] })
                .webkitSpeechRecognition)) ||
    null;

import {
    CONFIG,
    EXAMPLE_QUERY,
    MEDIA_FILTERS,
    MODES,
    PREF,
    ROUND_URL,
    type MediaFilter,
    type Mode,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Example, FlowCopy } from "../lib/translations.ts";
import { $, clearErrors, hide, post, setError } from "./flow-browser.ts";
import { bindPad, mood, type RoundBody } from "./flow-pad.ts";
import { bindResults, type Direction } from "./flow-results.ts";
import { DENIED, hasStt, listen, stitch, stopListening } from "./flow-voice.ts";

const flow = $("flow");
const home = !$("intent");
let mode = (home ? recall(PREF.mode, MODES) : undefined) ?? (flow.dataset.mode as Mode);
let media: MediaFilter = recall(PREF.media, MEDIA_FILTERS) ?? MEDIA_FILTERS[0];
const labels: FlowCopy = JSON.parse(flow.dataset.copy as string);
const samples: Example[] = JSON.parse(flow.dataset.examples as string);
const asked = new URLSearchParams(location.search).get(EXAMPLE_QUERY);
let example = samples.find((sample) => sample.id === asked && (home || sample.mode === mode));
if (example) mode = example.mode;
const form = $<HTMLFormElement>("form");
const submit = $<HTMLButtonElement>("submit");
const text = $<HTMLTextAreaElement>("text");
const roundStatus = $("round-status");
const modeButtons = form.querySelectorAll<HTMLButtonElement>("[data-mode]");
const mediaButtons = form.querySelectorAll<HTMLButtonElement>("[data-media]");
const modeDetails = form.querySelectorAll<HTMLElement>("[data-show-mode]");
const exampleButtons = form.querySelectorAll<HTMLButtonElement>("[data-example]");
type Draft = { text: string; exampleId?: string };
const drafts: Partial<Record<Mode, Draft | null>> = {};
function store(key: string, value?: string | null) {
    try {
        if (value) sessionStorage.setItem(key, value);
        else if (value === null) sessionStorage.removeItem(key);
        return sessionStorage.getItem(key);
    } catch {
        return null;
    }
}
function restoreDraft() {
    let draft = drafts[mode];
    if (draft === undefined) {
        try {
            draft = JSON.parse(store(`draft:${mode}`) ?? "null");
        } catch {
            draft = null;
        }
    }
    text.value = draft?.text ?? "";
    example = samples.find((sample) => sample.mode === mode && sample.id === draft?.exampleId);
}
function saveDraft(draft: Draft | null = { text: text.value, exampleId: example?.id }) {
    drafts[mode] = draft;
    store(`draft:${mode}`, draft && JSON.stringify(draft));
}
if (example) text.value = example.text;
else restoreDraft();

const show = (results: boolean, focus = true) => {
    form.hidden = results;
    $("choices").hidden = !results;
    document.querySelector(".landing")?.toggleAttribute("hidden", results);
    if (focus) (results ? $("options").querySelector("button") : text)?.focus();
};

const pad = bindPad(
    () => form.requestSubmit(),
    () => form.inert || results.busy,
);

text.addEventListener("input", () => saveDraft());
function syncMode() {
    for (const control of modeButtons) control.ariaPressed = String(control.dataset.mode === mode);
    for (const detail of modeDetails) detail.hidden = detail.dataset.showMode !== mode;
}
syncMode();
for (const button of modeButtons) {
    button.disabled = false;
    button.addEventListener("click", () => {
        const next = button.dataset.mode as Mode;
        if (next === mode || $("pad").dataset.phase === "sent") return;
        stopListening();
        mode = next;
        restoreDraft();
        clearErrors();
        remember(PREF.mode, mode);
        const detail = $(mode);
        if (detail) {
            const path = (url: string) => url.replace(/\/(intent|reply)\/?$/, "/" + mode);
            history.replaceState(null, "", path(location.pathname));
            document.title = detail.dataset.title!;
            $<HTMLMetaElement>("description").content = detail.textContent.trim();
            for (const link of document.querySelectorAll<HTMLLinkElement | HTMLAnchorElement>(
                "[rel=canonical],[hreflang]",
            ))
                link.href = path(link.href);
        }
        syncMode();
    });
}
for (const button of mediaButtons) {
    button.disabled = false;
    button.ariaPressed = String(button.dataset.media === media);
    button.addEventListener("click", () => {
        media = button.dataset.media as MediaFilter;
        remember(PREF.media, media);
        for (const control of mediaButtons) control.ariaPressed = String(control === button);
    });
}
for (const chip of exampleButtons) {
    chip.disabled = false;
    chip.addEventListener("click", () => {
        const sample = samples.find((sample) => sample.id === chip.dataset.example);
        if (!sample || sample.mode !== mode) return;
        example = sample;
        text.value = sample.text;
        clearErrors();
        saveDraft();
        text.focus();
    });
}

const feeling = (emotion: ReturnType<typeof pad.emotion>) => {
    if (emotion && Object.values(emotion).every((value) => value === 0)) return labels.neutral;
    const top = emotion && mood(emotion);
    return top ? labels[top] : labels.message;
};

function loader(on: boolean) {
    form.inert = on;
    $("loader").hidden = !on;
    roundStatus.textContent = on ? labels.loading : "";
    if (on) roundStatus.focus();
}

let last: { body: RoundBody; text: string } | null = null;

async function requestRound(direction?: Direction, shown: string[] = []) {
    if (results.busy || form.inert) return;
    stopListening();
    clearErrors();
    let t = text.value.trim();
    let emotion = pad.emotion();
    const [x, y] = pad.point;
    let body: RoundBody;
    if (direction && last) {
        body = (await import("./flow-media.ts")).rerollBody(last.body, direction, shown);
        t = last.text;
        emotion = body.emotion;
    } else {
        pad.settle();
        if (!t && !emotion) return (setError("text", labels.required), text.focus());
        if (t.length > CONFIG.TEXT_MAX)
            return (setError("text", `${labels.limit}: ${CONFIG.TEXT_MAX}`), text.focus());
        body = {
            mode,
            emotion,
            media,
            ...(example && t === example.text ? { example_id: example.id } : { text: t }),
        };
    }
    saveDraft();
    if (form.hidden && !direction) show(false);
    let restore = document.activeElement === submit ? submit : text;
    loader(true);
    try {
        const { status, data } = await post(ROUND_URL, body);
        if (status !== 200) {
            const field = data.field === "text" ? "text" : "form";
            if (field === "text") restore = text;
            setError(
                field,
                data.error ?? labels.retry,
                undefined,
                status === 429 ? "clock" : undefined,
            );
            return;
        }
        if (
            typeof data.token !== "string" ||
            !Array.isArray(data.options) ||
            data.options.length !== CONFIG.OPTIONS
        )
            throw new Error();
        last = { body, text: t };
        results.receive(data.token, data.options, { text: t, emotion });
        if (direction) return show(true, document.activeElement === roundStatus);
        $("asked-text").textContent = t || feeling(emotion);
        for (const chip of document.querySelectorAll<HTMLElement>("[data-asked]"))
            chip.hidden = chip.dataset.asked !== mode;
        const glyph = $("asked-glyph");
        const n = CONFIG.GLYPH_CELLS;
        const cell = Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n));
        glyph.hidden = !emotion;
        glyph.ariaLabel = feeling(emotion);
        glyph.ariaHidden = String(!t);
        [...glyph.children].forEach((dot, i) => dot.classList.toggle("on", i === cell));
        show(true, document.activeElement === roundStatus);
    } catch {
        setError("form", labels.retry, {
            label: labels.retry,
            run: () => void requestRound(direction, shown),
        });
    } finally {
        const focus = document.activeElement === roundStatus;
        loader(false);
        if (focus && !form.hidden) restore.focus();
        else if (focus && direction)
            document.querySelector<HTMLElement>(`[data-reroll=${direction}]`)?.focus();
    }
}

submit.onclick = (event) => event.detail < 2;
form.addEventListener("submit", (e) => {
    e.preventDefault();
    void requestRound();
});
flow.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    if (e.target === text && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) form.requestSubmit();
    } else if (e.repeat && e.target !== text) e.preventDefault();
});
if (hasStt()) {
    const dictate = $<HTMLButtonElement>("dictate");
    let listening = false;
    const toggle = (on: boolean) => {
        listening = on;
        dictate.ariaPressed = String(on);
        dictate.ariaLabel = on ? labels.listening : labels.dictate;
    };
    dictate.hidden = false;
    dictate.addEventListener("click", () => {
        if (listening) {
            stopListening();
            toggle(false);
            return;
        }
        const base = text.value;
        clearErrors();
        toggle(true);
        listen(
            document.documentElement.lang,
            (said) => {
                text.value = stitch([base, said]).slice(0, CONFIG.TEXT_MAX);
                saveDraft();
            },
            () => toggle(false),
            (reason) => {
                setError("text", DENIED.has(reason) ? labels.voiceDenied : labels.voiceFailed);
                toggle(false);
            },
        );
    });
}

const results = bindResults(
    labels,
    (restart) => {
        if (restart) {
            text.value = "";
            example = undefined;
            saveDraft(null);
            pad.reset();
        }
        clearErrors();
        hide();
        show(false);
    },
    (direction, shown) => void requestRound(direction, shown),
);
submit.disabled = false;

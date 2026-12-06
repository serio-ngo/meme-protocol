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
import { bindPad, mood } from "./flow-pad.ts";
import { bindResults } from "./flow-results.ts";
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
const modeButtons = form.querySelectorAll<HTMLButtonElement>("[data-mode]");
const mediaButtons = form.querySelectorAll<HTMLButtonElement>("[data-media]");
const modeDetails = form.querySelectorAll<HTMLElement>("[data-show-mode]");
const exampleButtons = form.querySelectorAll<HTMLButtonElement>("[data-example]");
type Draft = { text: string; exampleId?: string; manual?: boolean };
let manual = false;
const drafts: Partial<Record<Mode, Draft | null>> = {};
function restoreDraft() {
    let draft = drafts[mode];
    if (draft === undefined) {
        try {
            draft = JSON.parse(sessionStorage.getItem(`draft:${mode}`) ?? "null");
        } catch {
            draft = null;
        }
    }
    text.value = draft?.text ?? "";
    manual = !!draft?.manual;
    example = samples.find((sample) => sample.mode === mode && sample.id === draft?.exampleId);
}
function saveDraft(draft: Draft | null = { text: text.value, exampleId: example?.id, manual }) {
    drafts[mode] = draft;
    try {
        const key = `draft:${mode}`;
        if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
        else sessionStorage.removeItem(key);
    } catch {
        return;
    }
}
const state = document.documentElement.dataset;
const selection = state.reply;
delete state.reply;
if (selection) {
    drafts.reply = { text: selection, manual: true };
    example = undefined;
}
if (state.replyLimit !== undefined) setError("text", `${labels.limit}: ${CONFIG.TEXT_MAX}`);
if (example) text.value = example.text;
else restoreDraft();

let loading = false;

const show = (results: boolean) => {
    form.hidden = results;
    $("choices").hidden = !results;
    document.querySelector(".landing")?.toggleAttribute("hidden", results);
    (results ? $("options").querySelector("button") : text)?.focus();
};

const pad = bindPad(
    () => form.requestSubmit(),
    () => loading || results.busy,
    () => !manual,
);

text.addEventListener("input", () => saveDraft());
function syncMode() {
    for (const control of modeButtons)
        control.setAttribute("aria-pressed", String(control.dataset.mode === mode));
    for (const detail of modeDetails) detail.hidden = detail.dataset.showMode !== mode;
}
syncMode();
for (const button of modeButtons) {
    button.disabled = false;
    button.addEventListener("click", () => {
        const next = button.dataset.mode as Mode;
        if (next === mode || loading || $("pad").dataset.phase === "sent") return;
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
    button.setAttribute("aria-pressed", String(button.dataset.media === media));
    button.addEventListener("click", () => {
        media = button.dataset.media as MediaFilter;
        remember(PREF.media, media);
        for (const control of mediaButtons)
            control.setAttribute("aria-pressed", String(control === button));
    });
}
for (const chip of exampleButtons) {
    chip.disabled = false;
    chip.addEventListener("click", () => {
        const sample = samples.find((sample) => sample.id === chip.dataset.example);
        if (!sample || sample.mode !== mode || loading) return;
        manual = false;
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
    $("loader").hidden = !on;
    $("round-status").textContent = on ? labels.loading : "";
}

async function requestRound() {
    if (results.busy || loading) return;
    stopListening();
    clearErrors();
    const t = text.value.trim();
    const emotion = pad.emotion();
    pad.settle();
    if (!t && !emotion) return (setError("text", labels.required), text.focus());
    if (t.length > CONFIG.TEXT_MAX)
        return (setError("text", `${labels.limit}: ${CONFIG.TEXT_MAX}`), text.focus());
    const selected = example && t === example.text ? example : null;
    const body = selected
        ? { mode, example_id: selected.id, emotion, media }
        : { mode, text: t, emotion, media };
    saveDraft();
    if (form.hidden) show(false);
    loading = true;
    submit.setAttribute("aria-disabled", "true");
    loader(true);
    text.readOnly = true;
    try {
        const { status, data } = await post(ROUND_URL, body);
        if (status !== 200) {
            const field = data.field === "text" ? "text" : "form";
            setError(
                field,
                data.error ?? labels.retry,
                undefined,
                status === 429 ? "clock" : undefined,
            );
            if (field === "text") text.focus();
            return;
        }
        if (
            typeof data.token !== "string" ||
            !Array.isArray(data.options) ||
            data.options.length !== CONFIG.OPTIONS
        )
            throw new Error("Invalid round response");
        results.receive(data.token, data.options);
        $("asked-text").textContent = t || feeling(emotion);
        for (const chip of document.querySelectorAll<HTMLElement>("[data-asked]"))
            chip.hidden = chip.dataset.asked !== mode;
        const glyph = $("asked-glyph");
        const [x, y] = pad.point;
        const n = CONFIG.GLYPH_CELLS;
        const cell = Math.min(n - 1, Math.floor(y * n)) * n + Math.min(n - 1, Math.floor(x * n));
        glyph.hidden = !emotion;
        glyph.ariaLabel = feeling(emotion);
        glyph.setAttribute("aria-hidden", String(!t));
        [...glyph.children].forEach((dot, i) => dot.classList.toggle("on", i === cell));
        show(true);
    } catch {
        setError("form", labels.retry, { label: labels.retry, run: requestRound });
    } finally {
        loading = false;
        submit.removeAttribute("aria-disabled");
        loader(false);
        text.readOnly = false;
    }
}

submit.onclick = (event) => event.detail < 2;
form.addEventListener("submit", (e) => {
    e.preventDefault();
    void requestRound();
});
text.addEventListener("keydown", (e) => {
    if (manual || e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    form.requestSubmit();
});
if (hasStt()) {
    const dictate = $<HTMLButtonElement>("dictate");
    let listening = false;
    const toggle = (on: boolean) => {
        listening = on;
        dictate.setAttribute("aria-pressed", String(on));
        dictate.setAttribute("aria-label", on ? labels.listening : labels.dictate);
    };
    dictate.hidden = false;
    dictate.addEventListener("click", () => {
        if (listening) {
            stopListening();
            toggle(false);
            return;
        }
        if (loading) return;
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

const results = bindResults(labels, (restart) => {
    if (restart) {
        manual = false;
        text.value = "";
        example = undefined;
        saveDraft(null);
        pad.reset();
    }
    clearErrors();
    hide();
    show(false);
});
submit.disabled = false;

import { CONFIG, EXAMPLE_QUERY, ROUTES, type Mode } from "../lib/config.ts";
import type { Example, FlowCopy } from "../lib/translations.ts";
import { $, clearErrors, hide, post, setError } from "./flow-browser.ts";
import { bindPad, mood } from "./flow-pad.ts";
import { bindResults } from "./flow-results.ts";
import { DENIED, hasStt, listen, stitch, stopListening } from "./flow-voice.ts";

const flow = $("flow");
let mode = flow.dataset.mode as Mode;
const labels: FlowCopy = JSON.parse(flow.dataset.copy as string);
const samples: Example[] = JSON.parse(flow.dataset.examples as string);
const asked = new URLSearchParams(location.search).get(EXAMPLE_QUERY);
let example = samples.find((sample) => sample.id === asked && sample.mode === mode);
const form = $<HTMLFormElement>("form");
const submit = $<HTMLButtonElement>("submit");
const text = $<HTMLTextAreaElement>("text");
const reaction = $<HTMLInputElement>("reaction");
const modeButtons = form.querySelectorAll<HTMLButtonElement>("[data-mode]");
const exampleButtons = form.querySelectorAll<HTMLButtonElement>("[data-example]");
type Draft = { text: string; reaction: string; exampleId?: string };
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
    reaction.value = mode === "reply" ? (draft?.reaction ?? "") : "";
    example = samples.find((sample) => sample.mode === mode && sample.id === draft?.exampleId);
}
function saveDraft(
    draft: Draft | null = {
        text: text.value,
        reaction: reaction.value,
        exampleId: example?.id,
    },
) {
    drafts[mode] = draft;
    try {
        const key = `draft:${mode}`;
        if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
        else sessionStorage.removeItem(key);
    } catch {
        return;
    }
}
if (example) {
    text.value = example.text;
    reaction.value = example.reaction ?? "";
} else restoreDraft();

let loading = false;

const show = (results: boolean) => {
    form.hidden = results;
    $("choices").hidden = !results;
    (results ? $("options").querySelector("button") : text)?.focus();
};

const pad = bindPad(
    () => form.requestSubmit(),
    () => loading || results.busy,
);

form.addEventListener("input", () => saveDraft());
for (const button of modeButtons) {
    button.disabled = false;
    button.addEventListener("click", () => {
        const next = button.dataset.mode as Mode;
        if (next === mode || loading) return;
        stopListening();
        mode = next;
        restoreDraft();
        clearErrors();
        for (const control of modeButtons)
            control.setAttribute("aria-pressed", String(control === button));
        for (const chip of exampleButtons) chip.hidden = chip.dataset.exampleMode !== mode;
        $("reply-extra").hidden = reaction.disabled = mode !== "reply";
    });
}
for (const chip of exampleButtons) {
    chip.disabled = false;
    chip.addEventListener("click", () => {
        const sample = samples.find((sample) => sample.id === chip.dataset.example);
        if (!sample || sample.mode !== mode || loading) return;
        example = sample;
        text.value = sample.text;
        reaction.value = sample.reaction ?? "";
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

function loader(on: boolean, emotion: ReturnType<typeof pad.emotion>) {
    $("loader").hidden = !on;
    $("round-status").textContent = on ? labels.loading : "";
    if (!on) return;
    const [x, y] = pad.point;
    const mini = $("loader-pad");
    mini.hidden = !emotion;
    $("loader-text").toggleAttribute("hidden", Boolean(emotion));
    mini.style.setProperty("--x", String(x));
    mini.style.setProperty("--y", String(y));
    $("loader-first").textContent = feeling(emotion);
}

async function requestRound() {
    if (results.busy || loading) return;
    stopListening();
    clearErrors();
    const t = text.value.trim();
    const r = mode === "reply" ? reaction.value.trim() : "";
    const emotion = pad.emotion();
    pad.settle();
    if (!t && !emotion) return (setError("text", labels.required), text.focus());
    if (t.length > CONFIG.TEXT_MAX)
        return (setError("text", `${labels.limit}: ${CONFIG.TEXT_MAX}`), text.focus());
    if (r.length > CONFIG.REACTION_MAX)
        return (setError("reaction", `${labels.limit}: ${CONFIG.REACTION_MAX}`), reaction.focus());
    const selected =
        !emotion && example && t === example.text && r === (example.reaction ?? "")
            ? example
            : null;
    const body = selected
        ? { mode, example_id: selected.id }
        : { mode, text: t, ...(r && { reaction: r }), ...(emotion && { emotion }) };
    saveDraft();
    results.reset();
    if (form.hidden) show(false);
    loading = true;
    submit.setAttribute("aria-disabled", "true");
    loader(true, emotion);
    text.readOnly = reaction.readOnly = true;
    try {
        const { status, data } = await post(ROUTES.rounds, body);
        if (status !== 200) {
            const field = data.field === "text" || data.field === "reaction" ? data.field : "form";
            setError(field, data.error ?? labels.retry);
            if (field !== "form") $(field).focus();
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
        $("asked-reaction").textContent = r;
        show(true);
    } catch {
        setError("form", labels.retry, { label: labels.retry, run: requestRound });
    } finally {
        loading = false;
        submit.removeAttribute("aria-disabled");
        loader(false, null);
        text.readOnly = reaction.readOnly = false;
    }
}

form.addEventListener("submit", (e) => {
    e.preventDefault();
    void requestRound();
});
text.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    form.requestSubmit();
});
if (hasStt()) {
    const dictate = $<HTMLButtonElement>("dictate");
    let field: HTMLTextAreaElement | HTMLInputElement = text;
    let listening = false;
    const toggle = (on: boolean) => {
        listening = on;
        dictate.setAttribute("aria-pressed", String(on));
        dictate.setAttribute("aria-label", on ? labels.listening : labels.dictate);
    };
    for (const f of [text, reaction]) f.addEventListener("focus", () => (field = f));
    dictate.hidden = false;
    dictate.addEventListener("click", () => {
        if (listening) {
            stopListening();
            toggle(false);
            return;
        }
        if (loading) return;
        const target = reaction.disabled ? text : field;
        const base = target.value;
        const cap = target === text ? CONFIG.TEXT_MAX : CONFIG.REACTION_MAX;
        clearErrors();
        toggle(true);
        listen(
            document.documentElement.lang,
            (said) => {
                if (target.disabled) return;
                target.value = stitch([base, said]).slice(0, cap);
                target.dispatchEvent(new Event("input", { bubbles: true }));
            },
            () => toggle(false),
            (reason) => {
                setError(
                    target === text ? "text" : "reaction",
                    DENIED.has(reason) ? labels.voiceDenied : labels.voiceFailed,
                );
                toggle(false);
            },
        );
    });
}

const results = bindResults(labels, (restart) => {
    if (restart) {
        text.value = "";
        reaction.value = "";
        example = undefined;
        saveDraft(null);
        pad.reset();
    }
    clearErrors();
    hide();
    show(false);
});
submit.disabled = false;

import {
    CONFIG,
    EXAMPLE_QUERY,
    MEDIA_FILTERS,
    MODES,
    PREF,
    ROUND_URL,
    type Emotion,
    type MediaFilter,
    type Mode,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Example, FlowCopy } from "../lib/translations.ts";
import { $, clearErrors, hide, isData, post, roundOptions, setError, str } from "./flow-browser.ts";
import { bindPad, mood, nextReroll, rerollEmotion, type RoundBody } from "./flow-pad.ts";
import { bindResults, type Direction } from "./flow-results.ts";
import { DENIED, hasStt, listen, stitch, stopListening } from "./flow-voice.ts";

const flow = $("flow");
const home = !$("intent");
let mode = (home ? recall(PREF.mode, MODES) : undefined) ?? (flow.dataset.mode as Mode);
let media: MediaFilter = recall(PREF.media, MEDIA_FILTERS) ?? MEDIA_FILTERS[0];
const parse = (key: "copy" | "examples"): unknown => JSON.parse(flow.dataset[key] ?? "null");
const isCopy = (value: unknown): value is FlowCopy =>
    isData(value) &&
    Array.isArray(value.mood) &&
    value.mood.length === 3 &&
    value.mood.every((part) => typeof part === "string") &&
    "termsNotice media image gif mode intent reply examples message prompt limit submit loading javascript downloadFailed none retry alreadyPicked humanPick aiPick download open source edit again copyImage copyLink share captionAi writing editCaption caption done captionFailed reroll sadder happier atypical localAnswer tabOnly previewOnly forgetAnswer yes no unknown anonymous details required copied copyFailed expired result random match dictate listening voiceDenied voiceFailed stats agreement compared neurodivergent neurotypical total skipped different joy sadness surprise calm neutral fullscreen close language"
        .split(" ")
        .every((key) => typeof value[key] === "string");
const copy = parse("copy");
if (!isCopy(copy)) throw new Error("data-copy");
const labels = copy;
const examples = parse("examples");
const isExample = (value: unknown): value is Example =>
    isData(value) &&
    MODES.some((mode) => mode === value.mode) &&
    ["id", "label", "text"].every((key) => typeof value[key] === "string");
const samples = Array.isArray(examples) ? examples.filter(isExample) : [];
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
if (example) text.value = example.text;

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
        example = undefined;
        clearErrors();
        remember(PREF.mode, mode);
        const detail = $(mode);
        if (detail) {
            const path = (url: string) => url.replace(/\/(intent|reply)\/?$/, "/" + mode);
            history.replaceState(null, "", path(location.pathname));
            document.title = detail.dataset.title ?? document.title;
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
let inflight: AbortController | null = null;

const cancelRound = () => {
    inflight?.abort();
    inflight = null;
    loader(false);
};

window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    text.value = "";
    example = undefined;
    if (form.hidden) show(false);
});

type Ask = { body: RoundBody; t: string; emotion: Emotion | null };

function prepare(direction?: Direction): Ask | undefined {
    if (direction) {
        if (!last || !form.hidden) return;
        return {
            body: last.body,
            t: last.text,
            emotion: rerollEmotion(last.body.emotion, direction),
        };
    }
    const t = text.value.trim();
    const emotion = pad.emotion();
    pad.settle();
    if (!t && !emotion) return void (setError("text", labels.required), text.focus());
    if (t.length > CONFIG.TEXT_MAX)
        return void (setError("text", `${labels.limit}: ${CONFIG.TEXT_MAX}`), text.focus());
    const body: RoundBody = {
        mode,
        emotion,
        media,
        ...(example && t === example.text ? { example_id: example.id } : { text: t }),
    };
    return { body, t, emotion };
}

function drawAsked(t: string, emotion: Emotion | null, [x, y]: readonly [number, number]) {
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
}

function settleRound(restore: HTMLElement, direction?: Direction) {
    const focus = document.activeElement === roundStatus;
    loader(false);
    if (focus && !form.hidden) restore.focus();
    else if (focus && direction)
        document.querySelector<HTMLElement>(`[data-reroll=${direction}]`)?.focus();
}

async function requestRound(direction?: Direction) {
    if (results.busy || form.inert) return;
    stopListening();
    clearErrors();
    const point = pad.point;
    const ask = prepare(direction);
    if (!ask) return;
    const { body, t, emotion } = ask;
    if (form.hidden && !direction) show(false);
    let restore = document.activeElement === submit ? submit : text;
    const call = (inflight = new AbortController());
    loader(true);
    try {
        const { status, data } = await post(
            ROUND_URL,
            direction ? { ...body, emotion } : body,
            call.signal,
        );
        if (direction && last?.body !== body) return;
        if (status !== 200) {
            const field = data.field === "text" ? "text" : "form";
            if (field === "text") restore = text;
            setError(
                field,
                str(data.error) ?? labels.retry,
                undefined,
                status === 429 ? "clock" : undefined,
            );
            return;
        }
        const token = str(data.token);
        const options = roundOptions(data.options);
        if (token === undefined || !options) throw new Error();
        const next = nextReroll(
            body,
            options.map((o) => o.asset_id),
        );
        last = { body: next, text: t };
        results.receive(
            token,
            options,
            { text: t, emotion },
            next.exclude.length <= CONFIG.REROLL_HISTORY_MAX,
        );
        if (!direction) drawAsked(t, emotion, point);
        show(true, document.activeElement === roundStatus);
    } catch {
        if (call.signal.aborted || (direction && last?.body !== body)) return;
        setError("form", labels.retry, {
            label: labels.retry,
            run: () => void requestRound(direction),
        });
    } finally {
        if (inflight === call) inflight = null;
        if (!call.signal.aborted) settleRound(restore, direction);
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
        cancelRound();
        if (restart) {
            text.value = "";
            example = undefined;
            pad.reset();
        }
        clearErrors();
        hide();
        show(false);
    },
    (direction) => void requestRound(direction),
);
submit.disabled = false;

import {
    ASCII_ROUND,
    asciiOn,
    CONFIG,
    EXAMPLE_QUERY,
    MEDIA_FILTERS,
    OFFERED_MEDIA,
    MODES,
    PREF,
    ROUND_URL,
    SETS,
    type Emotion,
    type MediaFilter,
    type Mode,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Example, FlowCopy } from "../lib/translations.ts";
import {
    $,
    clearErrors,
    hide,
    isData,
    postLines,
    roundOptions,
    setError,
    str,
} from "./flow-browser.ts";
import { bindPad, mood, type RoundBody } from "./flow-pad.ts";
import { bindResults } from "./flow-results.ts";
import { DENIED, hasStt, listen, stitch, stopListening } from "./flow-voice.ts";

const flow = $("flow");
const home = !$("intent");
let mode = (home ? recall(PREF.mode, MODES) : undefined) ?? (flow.dataset.mode as Mode);
const offered = MEDIA_FILTERS.filter((m) => m !== "ascii" || asciiOn(location.hostname));
let media: MediaFilter = recall(PREF.media, offered) ?? (OFFERED_MEDIA[0] as MediaFilter);
const parse = (key: "copy" | "examples"): unknown => JSON.parse(flow.dataset[key] ?? "null");
const isCopy = (value: unknown): value is FlowCopy => isData(value);
const copy = parse("copy");
if (!isCopy(copy)) throw new Error("data-copy");
const labels = copy;
const examples = parse("examples");
const isExample = (value: unknown): value is Example => isData(value);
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
    button.hidden = !offered.includes(button.dataset.media as MediaFilter);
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

let batch: { body: RoundBody; signal: AbortSignal } | null = null;
let inflight: AbortController | null = null;

const cancelRound = () => {
    inflight?.abort();
    inflight = null;
    loader(false);
};

window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    cancelRound();
    text.value = "";
    example = undefined;
    if (form.hidden) show(false);
});

type Ask = { body: RoundBody; t: string; emotion: Emotion | null };

function prepare(): Ask | undefined {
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

function settleRound(restore: HTMLElement) {
    const focus = document.activeElement === roundStatus;
    loader(false);
    if (focus && !form.hidden) restore.focus();
}

async function fillSets(
    from: number,
    body: RoundBody,
    signal: AbortSignal,
    begin?: (receive: () => void) => void,
) {
    let next = from;
    const reply = await postLines(
        ROUND_URL,
        { ...body, from, exclude: results.ids(from) },
        signal,
        (line) => {
            const token = str(line.token);
            const options = roundOptions(line.options);
            if (token === undefined || !options) throw new Error();
            if (signal.aborted) return;
            const receive = () => results.receive(next, token, options, line.random === true);
            if (begin && next === from) begin(receive);
            else receive();
            next++;
        },
    ).catch(() => undefined);
    if (reply && reply.status !== 200 && !from) return reply;
    if (!next) throw new Error();
    if (!signal.aborted) results.fail(next);
}

async function requestRound() {
    if (results.busy || form.inert) return;
    stopListening();
    clearErrors();
    const point = pad.point;
    const ask = prepare();
    if (!ask) return;
    const { body, t, emotion } = ask;
    if (form.hidden) show(false);
    let restore = document.activeElement === submit ? submit : text;
    inflight?.abort();
    const call = (inflight = new AbortController());
    loader(true);
    try {
        const failed = await fillSets(0, body, call.signal, (receive) => {
            batch = { body, signal: call.signal };
            results.start(
                { text: t, emotion },
                body.media === "ascii" ? ASCII_ROUND.sets : SETS.length,
            );
            receive();
            drawAsked(t, emotion, point);
            show(true, document.activeElement === roundStatus);
            settleRound(restore);
        });
        if (failed) {
            const field = failed.data.field === "text" ? "text" : "form";
            if (field === "text") restore = text;
            setError(
                field,
                str(failed.data.error) ?? labels.retry,
                undefined,
                failed.status === 429 ? "clock" : undefined,
            );
        }
    } catch {
        if (call.signal.aborted) return;
        setError("form", labels.retry, { label: labels.retry, run: () => void requestRound() });
    } finally {
        if (!call.signal.aborted) settleRound(restore);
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
                setError("text", DENIED.has(reason) ? labels.voiceDenied : labels.retry);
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
    (from) => batch && void fillSets(from, batch.body, batch.signal),
);
submit.disabled = false;

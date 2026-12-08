import { chartData, type Stats } from "../lib/chart-data.ts";
import {
    ACTIVITY,
    ACTIVITY_SETTLE_MS,
    ACTIVITY_URL,
    ANSWER_URL,
    CHOICE_URL,
    CONFIG,
    DOUBLE_CLICK_MS,
    GIF_MIME,
    PREF,
    type Emotion,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, isStats, notify, post, query, setSource, str } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

export type Mark = "human" | "ai" | "same" | "dim";
export type Direction = keyof typeof CONFIG.REROLL;
export type Asked = { text: string; emotion: Emotion | null };

export const marks = (ids: string[], human: string | null, ai: string): Mark[] =>
    ids.map((id) => (id === human ? (id === ai ? "same" : "human") : id === ai ? "ai" : "dim"));

export function showStats(data: Stats) {
    chartData(data, document.documentElement.lang, (id, value, style) => {
        if (style) $(id).style.cssText = value;
        else $(id).textContent = value;
    });
    $("stats").hidden = false;
}

const media = () => import("./flow-media.ts");
const slots = () => Array<number>(CONFIG.OPTIONS).fill(0);
const newActivity = () => ({ receipt: "", sent: slots(), pending: slots() });
let activity = newActivity();
const dirty = new Set<typeof activity>();
let settle: ReturnType<typeof setTimeout> | undefined;
let labels: FlowCopy;
let clipboard: ReturnType<typeof createClipboard>;
let leave: (restart: boolean) => void;
let reroll: (direction: Direction) => void;
let away: IntersectionObserver;
let token = "";
let asked: Asked;
let options: Option[] = [];
let picked: Option | null = null;
let zoom: HTMLElement | null = null;
let sending = false;
let ended = false;
let canReroll = false;
let pending = false;
let answeredRound = false;
let override: string | null | undefined;

const flush = () => {
    clearTimeout(settle);
    for (const round of dirty) {
        if (!round.receipt) continue;
        dirty.delete(round);
        const masks = round.pending;
        round.pending = slots();
        masks.forEach((mask, i) => (round.sent[i] = (round.sent[i] ?? 0) | mask));
        const retry = () => {
            masks.forEach((mask, i) => {
                round.sent[i] = (round.sent[i] ?? 0) & ~mask;
                round.pending[i] = (round.pending[i] ?? 0) | mask;
            });
            dirty.add(round);
        };
        void post(ACTIVITY_URL, { receipt: round.receipt, masks }, undefined, true).then(
            ({ status }) => {
                if (status === 429 || status >= 500) retry();
            },
            retry,
        );
    }
};
const track = (round: typeof activity, slot: number) => (bit: keyof typeof ACTIVITY) => {
    const flag = 1 << ACTIVITY[bit];
    if ((round.sent[slot] ?? 0) & flag) return;
    round.pending[slot] = (round.pending[slot] ?? 0) | flag;
    dirty.add(round);
    scheduleFlush();
};
const scheduleFlush = () => {
    clearTimeout(settle);
    settle = setTimeout(flush, ACTIVITY_SETTLE_MS);
};
const ids = () => options.map((o) => o.asset_id);
const view = () =>
    void media().then((m) => {
        if (zoom) m.openViewer(zoom);
        zoom = null;
    });
const answerButtons = () => document.querySelectorAll<HTMLButtonElement>("[data-atypical]");
const dock = () => {
    if (document.activeElement === $("atypical-close"))
        answerButtons()[0]?.focus({ preventScroll: true });
    $("atypical").classList.remove("floating");
};
const preference = () =>
    override !== undefined ? (override ?? undefined) : recall(PREF.answer, CONFIG.ATYPICAL);
const showAnswer = (answer: string | undefined) => {
    $("atypical").classList.toggle("floating", answer === undefined);
    for (const button of answerButtons())
        button.ariaPressed = String(button.dataset.atypical === answer);
    $("forget-answer").hidden = answer === undefined;
};

function renderOptions() {
    const tile = query($<HTMLTemplateElement>("tile").content, ".cell");
    $("options").replaceChildren(
        ...options.map((o) => {
            const cell = tile.cloneNode(true) as HTMLElement;
            for (const img of cell.querySelectorAll("img")) img.src = o.url;
            const pick = query<HTMLButtonElement>(cell, ".tile");
            query<HTMLImageElement>(pick, "img").alt = o.alt;
            pick.ariaLabel = `${labels.humanPick}: ${o.alt}`;
            pick.onclick = (e) => {
                const mouse = e.pointerType === "mouse";
                if (!mouse || e.detail < 2) return void choose(o, mouse);
                if (sending || ended) zoom = cell;
                if (ended) view();
            };
            setSource(query<HTMLAnchorElement>(cell, "a"), o.url, labels.source);
            return cell;
        }),
    );
    ended = false;
    zoom = null;
    $("choices").classList.remove("picked");
    $("none").hidden = false;
    $("reroll").hidden = $("atypical").hidden = $("random").hidden = $("stats").hidden = true;
}

function notifySaved() {
    const saved = picked;
    const gif = saved?.mime === GIF_MIME;
    const mark = saved && track(activity, options.indexOf(saved));
    hide();
    notify(
        labels.alreadyPicked,
        false,
        saved && mark
            ? {
                  label: gif ? labels.copyLink : labels.copyImage,
                  run: () =>
                      void clipboard
                          .copy(saved)
                          .then((done) => done && mark(gif ? "copyLink" : "copyImage")),
              }
            : undefined,
    );
}

async function choose(o: Option | null, mouse = false) {
    if (sending || ended || $("choices").hidden) return;
    hide();
    void media();
    if (o) {
        const copied = track(activity, options.indexOf(o));
        void clipboard
            .copy(o, "", () => !ended || picked === o)
            .then((done) => done && copied("autoCopy"));
    }
    const priorAnswer = preference();
    const hold = mouse && new Promise<void>((r) => setTimeout(r, DOUBLE_CLICK_MS));
    sending = true;
    const edit = $<HTMLButtonElement>("edit");
    edit.disabled = true;
    try {
        const { status, data } = await post(CHOICE_URL, {
            token,
            asset_id: o?.asset_id ?? "none",
            atypical: priorAnswer,
        });
        if (status === 410) {
            notify(
                labels.expired,
                true,
                { label: labels.again, run: () => leave(true) },
                "restart",
            );
            return;
        }
        const aiPick = str(data.ai_pick);
        const stats = data.stats;
        if (status !== 200 || !aiPick || !isStats(stats)) throw new Error();
        picked =
            data.human_pick === undefined
                ? o
                : (options.find((opt) => opt.asset_id === data.human_pick) ?? null);
        if (data.human_pick !== undefined && data.human_pick !== "none" && !picked)
            throw new Error();
        activity.receipt = str(data.receipt) ?? "";
        if (dirty.has(activity)) scheduleFlush();
        answeredRound = priorAnswer !== undefined;
        await hold;
        renderEnd(aiPick, stats);
        if (picked !== o) notifySaved();
    } catch {
        zoom = null;
        notify(labels.retry, true);
    } finally {
        sending = false;
        edit.disabled = false;
    }
}

function bindEnd(cells: HTMLElement[]) {
    void media().then(
        (m) => {
            const round = activity;
            const tools = { labels, clipboard, receipt: () => round.receipt, asked: () => asked };
            cells.forEach((cell, i) => {
                const o = options[i];
                if (o) m.bindTools(cell, o, { ...tools, track: track(round, i) });
            });
            m.bindReroll($("reroll"), (direction) => {
                if (sending || !canReroll) return;
                flush();
                reroll(direction);
            });
            view();
        },
        () => notify(labels.retry, true),
    );
}

function renderEnd(aiPick: string, data: Stats) {
    ended = true;
    const grid = $("options");
    const tileMarks = marks(ids(), picked?.asset_id ?? null, aiPick);
    const cells = [...grid.querySelectorAll<HTMLElement>(".cell")];
    cells.forEach((cell, index) => {
        cell.dataset.mark = tileMarks[index];
        const tile = query(cell, "button");
        tile.ariaDisabled = "true";
        tile.ariaLabel = null;
        tile.tabIndex = -1;
    });
    bindEnd(cells);
    const ai = options.find((o) => o.asset_id === aiPick);
    const first = picked ?? ai;
    const lead = cells[first ? options.indexOf(first) : 0];
    if (!lead) throw new Error("cell");
    grid.insertBefore(lead, grid.firstChild);
    $("choices").classList.add("picked");
    $("random").hidden = !!ai;
    const different = ai && ai !== picked;
    $("summary-label").textContent = different
        ? labels.aiPick + ":"
        : ai
          ? labels.match
          : labels.random;
    $("summary-description").textContent = different ? ai.alt : "";
    $("none").hidden = true;
    $("reroll").hidden = !canReroll;
    $("atypical").hidden = false;
    showAnswer(preference());
    away.disconnect();
    away.observe(lead);
    $("end-title").focus();
    showStats(data);
}

async function setAnswer(answer: string | null) {
    if (pending) return;
    const round = activity.receipt;
    const atypical = $("atypical");
    try {
        if (answer !== null && !answeredRound && round) {
            pending = true;
            atypical.setAttribute("aria-busy", "true");
            const { status, data } = await post(ANSWER_URL, {
                receipt: round,
                atypical: answer,
            });
            if (status === 410) {
                if (round === activity.receipt) notify(labels.expired, true);
                return;
            }
            if (status !== 200 || !isStats(data.stats)) throw new Error();
            if (round === activity.receipt) {
                answeredRound = true;
                showStats(data.stats);
            }
        }
        override = undefined;
        if (!remember(PREF.answer, answer)) {
            override = answer;
            if (answer !== null) remember(PREF.answer, null);
            notify(labels.tabOnly, true);
        }
        if (round === activity.receipt) showAnswer(answer ?? undefined);
    } catch {
        if (round === activity.receipt) notify(labels.retry, true);
    } finally {
        pending = false;
        atypical.removeAttribute("aria-busy");
    }
}

export function bindResults(
    copy: FlowCopy,
    returnToComposer: (restart: boolean) => void,
    rerollRound: (direction: Direction) => void,
) {
    labels = copy;
    clipboard = createClipboard(copy);
    reroll = rerollRound;
    leave = (restart) => {
        if (sending) return;
        flush();
        returnToComposer(restart);
    };
    addEventListener("pagehide", flush);
    const atypical = $("atypical");
    away = new IntersectionObserver(
        ([e]) =>
            e &&
            atypical.classList.toggle(
                "away",
                !e.isIntersecting && e.boundingClientRect.bottom <= 0,
            ),
    );
    $("none").onclick = () => choose(null);
    $("edit").onclick = () => leave(false);
    for (const button of answerButtons())
        button.onclick = () => void setAnswer(button.dataset.atypical ?? null);
    $("atypical-close").onclick = dock;
    atypical.onkeydown = (e) => e.key === "Escape" && dock();
    $("forget-answer").onclick = () => {
        void setAnswer(null);
        dock();
        answerButtons()[0]?.focus();
    };
    return {
        get busy() {
            return sending;
        },
        receive(
            roundToken: string,
            roundOptions: Option[],
            roundAsked: Asked,
            rerollAvailable: boolean,
        ) {
            token = roundToken;
            if (!activity.receipt) dirty.delete(activity);
            activity = newActivity();
            asked = roundAsked;
            picked = null;
            options = roundOptions;
            canReroll = rerollAvailable;
            renderOptions();
        },
    };
}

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
    RETRIES,
    SETS,
    type Emotion,
    type MediaFilter,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, isStats, notify, post, query, setSource, str } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

export type Mark = "human" | "ai" | "same" | "dim";
export type Asked = { text: string; emotion: Emotion | null };

type Round = {
    status: "loading" | "ready" | "failed";
    token: string;
    options: Option[];
    cells: HTMLElement[];
    picked: Option | null;
    ai: string;
    random: boolean;
    activity: { receipt: string; masks: number[] };
    answered: boolean;
};

export const marks = (ids: string[], human: string | null, ai: string): Mark[] =>
    ids.map((id) => (id === human ? (id === ai ? "same" : "human") : id === ai ? "ai" : "dim"));

function showStats(data: Stats) {
    chartData(data.modes[kind], document.documentElement.lang, (id, value, style) => {
        if (style) $(id).style.cssText = value;
        else $(id).textContent = value;
    });
    $("stats-mode").textContent = ` · ${labels[kind]}`;
    $("stats").hidden = false;
}

const media = () => import("./flow-media.ts");
const slots = () => Array<number>(CONFIG.OPTIONS).fill(0);
const newRound = (): Round => ({
    status: "loading",
    token: "",
    options: [],
    cells: [],
    picked: null,
    ai: "",
    random: false,
    activity: { receipt: "", masks: slots() },
    answered: false,
});
const dirty = new Set<Round["activity"]>();
let settle: ReturnType<typeof setTimeout> | undefined;
let labels: FlowCopy;
let clipboard: ReturnType<typeof createClipboard>;
let leave: (restart: boolean) => void;
let retry: (from: number) => void;
let away: IntersectionObserver;
let sets: Round[] = SETS.map(newRound);
let latest: Stats | null = null;
const keep = (stats: Stats) => {
    if (
        !latest ||
        stats.rounds > latest.rounds ||
        (stats.rounds === latest.rounds && stats.votes >= latest.votes)
    )
        latest = stats;
};
let current = 0;
let generation = 0;
let asked: Asked;
let kind: MediaFilter = "image";
let zoom: HTMLElement | null = null;
const sending = new Set<Round>();
let pending = false;
let override: string | null | undefined;

const send = (receipt: string, masks: number[], tries = RETRIES): Promise<unknown> =>
    post(ACTIVITY_URL, { receipt, masks }, undefined, true).then(
        ({ status }) => status >= 500 && tries && send(receipt, masks, tries - 1),
        () => tries && send(receipt, masks, tries - 1),
    );
const flush = () => {
    clearTimeout(settle);
    for (const round of dirty) {
        if (!round.receipt) continue;
        dirty.delete(round);
        void send(round.receipt, round.masks);
        round.masks = slots();
    }
};
const track = (round: Round["activity"], slot: number) => (bit: keyof typeof ACTIVITY) => {
    round.masks[slot] = (round.masks[slot] ?? 0) | (1 << ACTIVITY[bit]);
    dirty.add(round);
    scheduleFlush();
};
const scheduleFlush = () => {
    clearTimeout(settle);
    settle = setTimeout(flush, ACTIVITY_SETTLE_MS);
};
const syncEdit = () =>
    void media()
        .then(
            (m) => m.writes(),
            () => false,
        )
        .then((writing) => {
            $<HTMLButtonElement>("edit").disabled = sending.size > 0 || writing;
        });
const view = () =>
    void media().then((m) => {
        if (zoom) m.openViewer(zoom);
        zoom = null;
    });
const move = (change: () => void) => {
    if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return change();
    document.startViewTransition(change).ready.catch(() => {});
};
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

function buildCells(round: Round) {
    const tile = query($<HTMLTemplateElement>("tile").content, ".cell");
    round.cells = round.options.map((o) => {
        const cell = tile.cloneNode(true) as HTMLElement;
        cell.style.viewTransitionName = "m-" + o.asset_id.replace(/[^\w-]/g, "_");
        if (o.caption === undefined)
            for (const img of cell.querySelectorAll("img")) img.src = o.url;
        const pick = query<HTMLButtonElement>(cell, ".tile");
        const img = query<HTMLImageElement>(pick, "img");
        img.alt = o.alt;
        img.onload = () =>
            cell.style.setProperty("--ratio", String(img.naturalHeight / img.naturalWidth));
        pick.ariaLabel = `${labels.humanPick}: ${o.alt}`;
        pick.onclick = (e) => {
            const mouse = e.pointerType === "mouse";
            if (!mouse || e.detail < 2) return void choose(round, o, mouse);
            if (sending.has(round) || round.picked) zoom = cell;
            if (round.picked) view();
        };
        const source = query<HTMLAnchorElement>(cell, "a");
        setSource(source, o.url, labels.source);
        source.hidden = o.caption !== undefined;
        if (o.caption !== undefined) {
            cell.classList.add("own");
            query(cell, ".caption").textContent = o.caption;
            void media().then((m) => m.bindVersions(cell, o, labels));
        }
        return cell;
    });
}

function mark() {
    query(document.body, ".sets").hidden = sets.length < 2;
    document.querySelectorAll<HTMLButtonElement>("[data-set]").forEach((button, i) => {
        const round = sets[i];
        if (!round) return;
        button.ariaCurrent = i === current ? "true" : null;
        button.dataset.state = round.picked ? "done" : round.status;
        query(button, ".state").textContent = round.picked
            ? labels.done
            : round.status === "loading"
              ? labels.loading
              : round.status === "failed"
                ? labels.retry
                : "";
    });
}

function render() {
    const round = sets[current];
    if (!round) return;
    const ready = round.status === "ready";
    const end = !!round.picked;
    mark();
    $("options").hidden = !ready;
    $("set-state").hidden = ready;
    $("set-status").textContent = round.status === "loading" ? labels.loading : "";
    $("set-wait").hidden = round.status !== "loading";
    $("set-retry").hidden = round.status !== "failed";
    zoom = null;
    $("choices").classList.toggle("picked", end);
    $("atypical").hidden = !end;
    $("stats").hidden = true;
    $("random").hidden = !round.random;
    $("summary-label").textContent = $("summary-description").textContent = "";
    if (ready) $("options").replaceChildren(...round.cells);
    away.disconnect();
    if (!end) return;
    const ai = round.options.find((o) => o.asset_id === round.ai);
    const different = ai && ai !== round.picked;
    $("summary-label").textContent = different
        ? labels.aiPick + ":"
        : ai
          ? labels.match
          : labels.random;
    $("summary-description").textContent = different ? ai.alt : "";
    showAnswer(preference());
    if (round.cells[0]) away.observe(round.cells[0]);
    if (latest) showStats(latest);
}

function notifySaved(round: Round) {
    const saved = round.picked;
    const gif = saved?.mime === GIF_MIME;
    const copied = saved && track(round.activity, round.options.indexOf(saved));
    hide();
    notify(
        labels.alreadyPicked,
        false,
        saved && copied
            ? {
                  label: gif ? labels.copyLink : labels.copyImage,
                  run: () =>
                      void clipboard
                          .copy(saved)
                          .then((done) => done && copied(gif ? "copyLink" : "copyImage")),
              }
            : undefined,
    );
}

async function choose(round: Round, o: Option, mouse = false) {
    if (sending.has(round) || round.picked || $("choices").hidden) return;
    hide();
    void media();
    const copied = track(round.activity, round.options.indexOf(o));
    void clipboard
        .copy(o, "", () => !round.picked || round.picked === o)
        .then((done) => done && copied("autoCopy"));
    const priorAnswer = preference();
    const hold = mouse && new Promise<void>((r) => setTimeout(r, DOUBLE_CLICK_MS));
    sending.add(round);
    syncEdit();
    try {
        const { status, data } = await post(CHOICE_URL, {
            token: round.token,
            asset_id: o.asset_id,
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
        const human =
            data.human_pick === undefined
                ? o
                : round.options.find((opt) => opt.asset_id === data.human_pick);
        if (!human) throw new Error();
        round.activity.receipt = str(data.receipt) ?? "";
        if (dirty.has(round.activity)) scheduleFlush();
        round.answered = priorAnswer !== undefined;
        await hold;
        round.picked = human;
        round.ai = aiPick;
        keep(stats);
        finish(round);
        const now = preference();
        if (!round.answered && now !== undefined) void setAnswer(now);
        if (sets[current] === round)
            move(() => {
                render();
                $("end-title").focus();
            });
        else mark();
        if (human !== o) notifySaved(round);
    } catch {
        if (sets[current] === round) zoom = null;
        notify(labels.retry, true);
    } finally {
        sending.delete(round);
        syncEdit();
    }
}

function finish(round: Round) {
    const tileMarks = marks(
        round.options.map((o) => o.asset_id),
        round.picked?.asset_id ?? null,
        round.ai,
    );
    round.cells.forEach((cell, index) => {
        cell.dataset.mark = tileMarks[index];
        const tile = query(cell, "button");
        tile.ariaDisabled = "true";
        tile.ariaLabel = null;
        tile.tabIndex = -1;
    });
    const cells = round.cells;
    const lead = cells[round.picked ? round.options.indexOf(round.picked) : 0];
    if (!lead) throw new Error("cell");
    void media().then(
        (m) => {
            const tools = {
                labels,
                clipboard,
                receipt: () => round.activity.receipt,
                asked: () => asked,
                syncEdit,
            };
            cells.forEach((cell, i) => {
                const o = round.options[i];
                if (o) m.bindTools(cell, o, { ...tools, track: track(round.activity, i) });
            });
            const picked = round.picked;
            if (picked?.caption !== undefined)
                m.bindJoin(
                    lead,
                    picked,
                    round.options.flatMap((o, i) => {
                        const other = cells[i];
                        return o === picked || !other ? [] : [[other, o] as const];
                    }),
                );
            if (sets[current] === round) view();
        },
        () => notify(labels.retry, true),
    );
    round.cells = [lead, ...cells.filter((cell) => cell !== lead)];
}

async function setAnswer(answer: string | null) {
    if (pending) return;
    const batch = generation;
    const atypical = $("atypical");
    const owed = () => sets.filter((r) => r.picked && r.activity.receipt && !r.answered);
    let expired = false;
    try {
        if (answer !== null && owed().length) {
            pending = true;
            atypical.setAttribute("aria-busy", "true");
            let failed = false;
            for (let todo = owed(); todo.length && !failed; todo = owed()) {
                const replies = await Promise.all(
                    todo.map(async (r) => {
                        const { status, data } = await post(ANSWER_URL, {
                            receipt: r.activity.receipt,
                            atypical: answer,
                        });
                        if (status === 410) r.answered = expired = true;
                        if (status !== 200 || !isStats(data.stats))
                            return status === 200 ? 500 : status;
                        r.answered = true;
                        keep(data.stats);
                        return status;
                    }),
                );
                failed = replies.some((status) => status !== 200 && status !== 410);
            }
            if (batch === generation && latest && sets[current]?.picked) showStats(latest);
            if (failed) throw new Error();
        }
        override = undefined;
        if (!remember(PREF.answer, answer)) {
            override = answer;
            if (answer !== null) remember(PREF.answer, null);
            notify(labels.tabOnly, true);
        }
        if (batch === generation) showAnswer(answer ?? undefined);
        if (expired && batch === generation) notify(labels.expired, true);
    } catch {
        if (batch === generation) notify(labels.retry, true);
    } finally {
        pending = false;
        atypical.removeAttribute("aria-busy");
    }
}

const api = {
    get busy() {
        return sending.size > 0;
    },
    ids: (before: number) => sets.slice(0, before).flatMap((r) => r.options.map((o) => o.asset_id)),
    start(roundAsked: Asked, roundMedia: MediaFilter) {
        for (const r of sets) if (!r.activity.receipt) dirty.delete(r.activity);
        generation++;
        sets = SETS.map(newRound);
        latest = null;
        current = 0;
        asked = roundAsked;
        kind = roundMedia;
    },
    receive(index: number, token: string, options: Option[], random: boolean) {
        const round = sets[index];
        if (!round) return;
        Object.assign(round, { token, options, random, status: "ready" });
        buildCells(round);
        if (index !== current) mark();
        else if (index) {
            move(render);
            notify(labels.done);
        } else render();
    },
    fail(from: number) {
        sets.forEach((round, i) => {
            if (i >= from && round.status === "loading") round.status = "failed";
        });
        if (current >= from) render();
        else mark();
    },
};

export function bindResults(
    copy: FlowCopy,
    returnToComposer: (restart: boolean) => void,
    retrySets: (from: number) => void,
) {
    labels = copy;
    clipboard = createClipboard(copy);
    retry = retrySets;
    document.documentElement.style.setProperty("--switch", `${CONFIG.SWITCH_MS}ms`);
    leave = (restart) => {
        if (sending.size) return;
        void media().then((m) => m.stopExport());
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
    document.querySelectorAll<HTMLButtonElement>("[data-set]").forEach((button, i) => {
        button.onclick = () => {
            if (i === current) return;
            hide();
            current = i;
            move(render);
        };
    });
    $("set-retry").onclick = () => {
        const from = sets.findIndex((round) => round.status === "failed");
        sets.forEach((round, i) => {
            if (i >= from && round.status === "failed") round.status = "loading";
        });
        render();
        retry(from);
    };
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
    return api;
}

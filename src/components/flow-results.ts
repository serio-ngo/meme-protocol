import { chartData, type Stats } from "../lib/chart-data.ts";
import {
    ACTIVITY,
    ACTIVITY_SETTLE_MS,
    ACTIVITY_URL,
    CHOICE_URL,
    CONFIG,
    DOUBLE_CLICK_MS,
    GIF_MIME,
    RETRIES,
    SETS,
    type MediaFilter,
} from "../lib/config.ts";
import { clicked, record } from "../lib/profile.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { bindCard, preference } from "./answer-card.ts";
import { $, hide, isStats, notify, post, query, setSource, str } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";
import { bindLife, given } from "./life.ts";

export type Mark = "human" | "ai" | "same" | "dim";

type Round = {
    status: "loading" | "ready" | "failed";
    token: string;
    options: Option[];
    cells: HTMLElement[];
    lead?: HTMLElement;
    picked: Option | null;
    ai: string;
    random: boolean;
    activity: { receipt: string; masks: number[]; answered: boolean };
};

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
const format = (o: Option): MediaFilter =>
    o.ascii ? "ascii" : o.mime === GIF_MIME ? "gif" : "image";
const slots = () => Array<number>(CONFIG.OPTIONS).fill(0);
const newRound = (): Round => ({
    status: "loading",
    token: "",
    options: [],
    cells: [],
    picked: null,
    ai: "",
    random: false,
    activity: { receipt: "", masks: slots(), answered: false },
});
const dirty = new Set<Round["activity"]>();
let settle: ReturnType<typeof setTimeout> | undefined;
let labels: FlowCopy;
let clipboard: ReturnType<typeof createClipboard>;
let leave: (restart: boolean) => void;
let retry: (from: number) => void;
let card: ReturnType<typeof bindCard>;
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
let zoom: HTMLElement | null = null;
const sending = new Set<Round>();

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
const track = (round: Round, slot: number) => (bit: keyof typeof ACTIVITY) => {
    const { activity, options } = round;
    activity.masks[slot] = (activity.masks[slot] ?? 0) | (1 << ACTIVITY[bit]);
    dirty.add(activity);
    const o = options[slot];
    if (o) clicked(bit, format(o));
    scheduleFlush();
};
const scheduleFlush = () => {
    clearTimeout(settle);
    settle = setTimeout(flush, ACTIVITY_SETTLE_MS);
};
const syncEdit = () => ($<HTMLButtonElement>("edit").disabled = sending.size > 0);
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
function buildCells(round: Round) {
    const tile = query($<HTMLTemplateElement>("tile").content, ".cell");
    round.cells = round.options.map((o) => {
        const cell = tile.cloneNode(true) as HTMLElement;
        cell.style.viewTransitionName = "m-" + o.asset_id.replace(/[^\w-]/g, "_");
        if (!o.ascii) for (const img of cell.querySelectorAll("img")) img.src = o.url;
        const pick = query<HTMLButtonElement>(cell, ".tile");
        const img = query<HTMLImageElement>(pick, "img");
        img.alt = o.join ? `${o.alt} | ${o.join.alt}` : o.alt;
        img.onload = () =>
            cell.style.setProperty("--ratio", String(img.naturalHeight / img.naturalWidth));
        pick.ariaLabel = `${labels.humanPick}: ${img.alt}`;
        pick.onclick = (e) => e.detail < 2 && void choose(round, o, e.detail > 0);
        pick.ondblclick = () => {
            if (sending.has(round) || round.picked) zoom = cell;
            if ($("choices").classList.contains("picked")) view();
        };
        const source = query<HTMLAnchorElement>(cell, "a");
        setSource(source, o.url, labels.source);
        source.hidden = !!o.ascii;
        query(cell, ".caption").textContent = o.caption;
        cell.classList.toggle("own", !!o.ascii);
        cell.classList.toggle("pair", !!o.join);
        if (o.ascii) void media().then((m) => m.bindVersions(cell, o, labels));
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
    $("choices").classList.toggle("picked", end);
    card.show(end, round.lead);
    $("stats").hidden = true;
    $("random").hidden = !round.random;
    $("summary-label").textContent = $("summary-description").textContent = "";
    if (ready) $("options").replaceChildren(...round.cells);
    if (!end) return;
    const ai = round.options.find((o) => o.asset_id === round.ai);
    const different = ai && ai !== round.picked;
    $("summary-label").textContent = different
        ? labels.aiPick + ":"
        : ai
          ? labels.match
          : labels.random;
    $("summary-description").textContent = different ? ai.alt : "";
    if (latest) showStats(latest);
}

function notifySaved(round: Round) {
    const saved = round.picked;
    const gif = saved?.mime === GIF_MIME;
    const cell = saved && round.cells[round.options.indexOf(saved)];
    hide();
    notify(
        labels.alreadyPicked,
        false,
        cell
            ? {
                  label: gif ? labels.copyLink : labels.copyImage,
                  run: () => query(cell, `[data-tool=${gif ? "link" : "copy"}]`).click(),
              }
            : undefined,
    );
}

function recordPick(round: Round, o: Option) {
    const set = SETS[sets.indexOf(round)];
    const same = round.random ? null : o.asset_id === round.ai;
    if (set) record({ what: "pick", media: format(o), set, same });
}

async function choose(round: Round, o: Option, pointer = false) {
    if (sending.has(round) || round.picked || $("choices").hidden) return;
    zoom = null;
    hide();
    void media();
    const copied = track(round, round.options.indexOf(o));
    void clipboard
        .copy(o, undefined, () => !round.picked || round.picked === o)
        .then((done) => done && copied("autoCopy"));
    const priorAnswer = preference();
    const hold = pointer && new Promise<void>((r) => setTimeout(r, DOUBLE_CLICK_MS));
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
        round.activity.answered = priorAnswer !== undefined;
        await hold;
        round.picked = human;
        round.ai = aiPick;
        keep(stats);
        finish(round, human !== o);
        const now = preference();
        if (!round.activity.answered && now !== undefined) void card.answer(now);
        if (sets[current] === round)
            move(() => {
                render();
                $("end-title").focus();
                view();
            });
        else mark();
    } catch {
        notify(labels.retry, true);
    } finally {
        sending.delete(round);
        syncEdit();
    }
}

function finish(round: Round, already: boolean) {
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
    if (round.picked) recordPick(round, round.picked);
    void media().then(
        (m) => {
            const tools = { labels, clipboard, ai: !round.random };
            cells.forEach((cell, i) => {
                const o = round.options[i];
                if (!o) return;
                m.bindTools(cell, o, { ...tools, track: track(round, i) });
                m.bindJoin(cell, o);
            });
            if (already) notifySaved(round);
        },
        () => notify(labels.retry, true),
    );
    round.lead = lead;
}

const api = {
    get busy() {
        return sending.size > 0;
    },
    ids: (before: number) =>
        sets
            .slice(0, before)
            .flatMap((r) => r.options)
            .map((o) => o.asset_id),
    start() {
        for (const r of sets) if (!r.activity.receipt) dirty.delete(r.activity);
        generation++;
        sets = SETS.map(newRound);
        latest = null;
        current = 0;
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
    card = bindCard({
        copy,
        owed: () =>
            [...sets.filter((r) => r.picked).map((r) => r.activity), ...given].filter(
                (r) => r.receipt && !r.answered,
            ),
        saved: keep,
        settled: () => latest && sets[current]?.picked && showStats(latest),
        batch: () => generation,
    });
    bindLife(copy.retry, card);
    document.querySelectorAll<HTMLButtonElement>("[data-set]").forEach((button, i) => {
        button.onclick = () => {
            if (i === current) return;
            hide();
            zoom = null;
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
    return api;
}

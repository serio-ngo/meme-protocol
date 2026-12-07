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
import { $, hide, notify, post, setSource } from "./flow-browser.ts";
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

export function bindResults(
    labels: FlowCopy,
    returnToComposer: (restart: boolean) => void,
    reroll: (direction: Direction) => void,
) {
    const clipboard = createClipboard(labels);
    const media = () => import("./flow-media.ts");
    const masks = new Map<string, number[]>();
    const receipts = new Map<string, string>();
    let settle: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
        clearTimeout(settle);
        for (const [round, m] of masks) {
            const sealed = receipts.get(round);
            if (!sealed) continue;
            masks.delete(round);
            void fetch(ACTIVITY_URL, {
                method: "POST",
                keepalive: true,
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ receipt: sealed, masks: m }),
            }).catch(() => {});
        }
    };
    addEventListener("pagehide", flush);
    const track = (round: string, slot: number) => (bit: keyof typeof ACTIVITY) => {
        const m = masks.get(round) ?? Array<number>(CONFIG.OPTIONS).fill(0);
        m[slot] = (m[slot] ?? 0) | (1 << ACTIVITY[bit]);
        masks.set(round, m);
        clearTimeout(settle);
        settle = setTimeout(flush, ACTIVITY_SETTLE_MS);
    };
    const tools = { labels, clipboard, receipt: () => receipt, asked: () => asked };
    const grid = $("options");
    const choices = $("choices");
    let token = "";
    let receipt = "";
    let asked: Asked;
    let options: Option[] = [];
    const ids = () => options.map((o) => o.asset_id);
    let picked: Option | null = null;
    let zoom: HTMLElement | null = null;
    const view = () =>
        void media().then((m) => {
            if (zoom) m.openViewer(zoom);
            zoom = null;
        });
    let sending = false;
    let ended = false;
    let canReroll = false;
    const answerButtons = document.querySelectorAll<HTMLButtonElement>("[data-atypical]");
    const forget = $("forget-answer");
    const close = $("atypical-close");
    const atypical = $("atypical");
    let pending = false;
    let answeredRound = false;
    const dock = () => {
        if (document.activeElement === close) answerButtons[0]?.focus({ preventScroll: true });
        atypical.classList.remove("floating");
    };
    const away = new IntersectionObserver(([e]) =>
        atypical.classList.toggle("away", !e!.isIntersecting && e!.boundingClientRect.bottom <= 0),
    );
    let override: string | null | undefined;
    const preference = () =>
        override !== undefined ? (override ?? undefined) : recall(PREF.answer, CONFIG.ATYPICAL);
    const showAnswer = (answer: string | undefined) => {
        atypical.classList.toggle("floating", answer === undefined);
        for (const button of answerButtons)
            button.ariaPressed = String(button.dataset.atypical === answer);
        forget.hidden = answer === undefined;
    };

    function renderOptions() {
        const tile = $<HTMLTemplateElement>("tile").content.firstElementChild!;
        grid.replaceChildren(
            ...options.map((o) => {
                const cell = tile.cloneNode(true) as HTMLElement;
                for (const img of cell.querySelectorAll("img")) img.src = o.url;
                const pick = cell.querySelector<HTMLButtonElement>(".tile")!;
                pick.querySelector("img")!.alt = o.alt;
                pick.ariaLabel = `${labels.humanPick}: ${o.alt}`;
                pick.onclick = (e) => {
                    const mouse = e.pointerType === "mouse";
                    if (!mouse || e.detail < 2) return void choose(o, mouse);
                    if (sending || ended) zoom = cell;
                    if (ended) view();
                };
                setSource(cell.querySelector("a")!, o.url, labels.source);
                return cell;
            }),
        );
        ended = false;
        zoom = null;
        choices.classList.remove("picked");
        $("none").hidden = false;
        $("reroll").hidden = atypical.hidden = $("random").hidden = $("stats").hidden = true;
    }

    async function choose(o: Option | null, mouse = false) {
        if (sending || ended || choices.hidden) return;
        hide();
        void media();
        if (o) {
            const copied = track(token, options.indexOf(o));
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
                notify(labels.expired, true, { label: labels.again, run: restart }, "restart");
                return;
            }
            if (status !== 200 || !data.ai_pick || !data.stats) throw new Error();
            picked =
                data.human_pick === undefined
                    ? o
                    : (options.find((opt) => opt.asset_id === data.human_pick) ?? null);
            if (data.human_pick !== undefined && data.human_pick !== "none" && !picked)
                throw new Error();
            receipt = data.receipt ?? "";
            receipts.set(token, receipt);
            answeredRound = priorAnswer !== undefined;
            await hold;
            renderEnd(data.ai_pick, data.stats);
            if (picked !== o) {
                const saved = picked;
                const gif = saved?.mime === GIF_MIME;
                const mark = saved && track(token, options.indexOf(saved));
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
        } catch {
            zoom = null;
            notify(labels.retry, true);
        } finally {
            sending = false;
            edit.disabled = false;
        }
    }

    function renderEnd(aiPick: string, data: Stats) {
        ended = true;
        const tileMarks = marks(ids(), picked?.asset_id ?? null, aiPick);
        const cells = [...grid.querySelectorAll<HTMLElement>(".cell")];
        cells.forEach((cell, index) => {
            cell.dataset.mark = tileMarks[index];
            const tile = cell.querySelector("button")!;
            tile.ariaDisabled = "true";
            tile.ariaLabel = null;
            tile.tabIndex = -1;
        });
        void media().then(
            (m) => {
                const round = token;
                cells.forEach((cell, i) =>
                    m.bindTools(cell, options[i]!, { ...tools, track: track(round, i) }),
                );
                m.bindReroll($("reroll"), (direction) => {
                    if (sending || !canReroll) return;
                    flush();
                    reroll(direction);
                });
                view();
            },
            () => notify(labels.retry, true),
        );
        const ai = options.find((o) => o.asset_id === aiPick);
        grid.insertBefore(cells[options.indexOf(picked ?? ai ?? options[0]!)]!, grid.firstChild);
        choices.classList.add("picked");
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
        atypical.hidden = false;
        showAnswer(preference());
        away.disconnect();
        away.observe(grid.firstElementChild!);
        $("end-title").focus();
        showStats(data);
    }

    const leave = (restart: boolean) => {
        if (sending) return;
        flush();
        returnToComposer(restart);
    };
    const restart = () => leave(true);

    $("none").onclick = () => choose(null);
    $("edit").onclick = () => leave(false);
    const setAnswer = async (answer: string | null) => {
        if (pending) return;
        const round = receipt;
        try {
            if (answer !== null && !answeredRound && round) {
                pending = true;
                atypical.setAttribute("aria-busy", "true");
                const { status, data } = await post(ANSWER_URL, {
                    receipt: round,
                    atypical: answer,
                });
                if (status === 410) {
                    if (round === receipt) notify(labels.expired, true);
                    return;
                }
                if (status !== 200 || !data.stats) throw new Error();
                if (round === receipt) {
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
            if (round === receipt) showAnswer(answer ?? undefined);
        } catch {
            if (round === receipt) notify(labels.retry, true);
        } finally {
            pending = false;
            atypical.removeAttribute("aria-busy");
        }
    };
    for (const button of answerButtons)
        button.onclick = () => void setAnswer(button.dataset.atypical!);
    close.onclick = dock;
    atypical.onkeydown = (e) => e.key === "Escape" && dock();
    forget.onclick = () => {
        void setAnswer(null);
        dock();
        answerButtons[0]?.focus();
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
            receipt = "";
            asked = roundAsked;
            picked = null;
            options = roundOptions;
            canReroll = rerollAvailable;
            renderOptions();
        },
    };
}

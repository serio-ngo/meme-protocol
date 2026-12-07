import {
    ANSWER_URL,
    CHOICE_URL,
    CONFIG,
    DOUBLE_CLICK_MS,
    PREF,
    type Emotion,
} from "../lib/config.ts";
import { recall, remember } from "../lib/preferences.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, post, setSource, statText, type Stats } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

export type Mark = "human" | "ai" | "same" | "dim";
export type Direction = keyof typeof CONFIG.REROLL;
export type Asked = { text: string; emotion: Emotion | null };

export const marks = (ids: string[], human: string | null, ai: string): Mark[] =>
    ids.map((id) => (id === human ? (id === ai ? "same" : "human") : id === ai ? "ai" : "dim"));

export function showStats(data: Stats) {
    const language = document.documentElement.lang;
    const different = data.different;
    $("rounds").textContent = statText(data.rounds, language, false);
    $("same").textContent = statText(different === null ? null : 100 - different, language, true);
    $("different").textContent = statText(different, language, true);
    $("bar").hidden = different === null;
    $("bar").style.setProperty("--different", `${different}%`);
    $("votes").textContent = statText(data.votes, language, false);
    const max = Math.max(1, ...Object.values(data.groups).map((g) => g.rounds));
    for (const [key, g] of Object.entries(data.groups)) {
        const row = $(`group-${key}`);
        const parts = [g.same, g.different, g.rounds - g.same - g.different];
        row.querySelector("b")!.textContent = statText(g.rounds, language, false);
        row.style.setProperty("--length", `${(100 * g.rounds) / max}%`);
        row.querySelectorAll("i").forEach((segment, i) => {
            segment.style.flexGrow = String(parts[i]);
            segment.hidden = !parts[i];
            segment.lastElementChild!.textContent = String(parts[i]);
        });
    }
    $("stats").hidden = false;
}

export function bindResults(
    labels: FlowCopy,
    returnToComposer: (restart: boolean) => void,
    reroll: (direction: Direction, shown: string[]) => void,
) {
    const copy = createClipboard(labels);
    const media = () => import("./flow-media.ts");
    const tools = { labels, copy, receipt: () => receipt, asked: () => asked };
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
    const answerButtons = document.querySelectorAll<HTMLButtonElement>("[data-atypical]");
    const forget = $("forget-answer");
    const atypical = $("atypical");
    const dock = () => atypical.classList.remove("floating");
    const away = new IntersectionObserver(([e]) =>
        atypical.classList.toggle("away", !e!.isIntersecting),
    );
    const stored = () => recall(PREF.answer, CONFIG.ATYPICAL);
    const showAnswer = () => {
        const answer = stored();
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
                cell.querySelector<HTMLImageElement>(".tile img")!.alt = o.alt;
                const pick = cell.querySelector<HTMLButtonElement>(".tile")!;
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
        $("reroll").hidden = $("atypical").hidden = $("random").hidden = $("stats").hidden = true;
    }

    async function choose(o: Option | null, mouse = false) {
        if (sending || ended || choices.hidden) return;
        picked = o;
        hide();
        void media();
        if (o) void copy(o);
        const hold = mouse && new Promise<void>((r) => setTimeout(r, DOUBLE_CLICK_MS));
        sending = true;
        const edit = $<HTMLButtonElement>("edit");
        edit.disabled = true;
        try {
            const { status, data } = await post(CHOICE_URL, {
                token,
                asset_id: o?.asset_id ?? "none",
                atypical: stored(),
            });
            if (status === 410) {
                notify(labels.expired, true, { label: labels.again, run: restart }, "restart");
                return;
            }
            if (status !== 200 || !data.ai_pick || !data.stats) throw new Error();
            receipt = data.receipt ?? "";
            await hold;
            renderEnd(data.ai_pick, data.stats);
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
                cells.forEach((cell, i) => m.bindTools(cell, options[i]!, tools));
                m.bindReroll($("reroll"), go);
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
        $("reroll").hidden = $("atypical").hidden = false;
        showAnswer();
        away.disconnect();
        away.observe(grid.firstElementChild!);
        $("end-title").focus();
        showStats(data);
    }

    const leave = (restart: boolean) => {
        if (!sending) returnToComposer(restart);
    };
    const restart = () => leave(true);

    $("none").onclick = () => choose(null);
    $("edit").onclick = () => leave(false);
    const go = (direction: Direction) => {
        if (!sending) reroll(direction, ids());
    };
    const setAnswer = async (answer: string | null) => {
        const sent =
            answer === null ||
            stored() ||
            !receipt ||
            (await post(ANSWER_URL, { receipt, atypical: answer }).catch(() => ({ status: 0 })))
                .status === 200;
        if (sent && remember(PREF.answer, answer)) showAnswer();
        else notify(labels.retry, true);
    };
    for (const button of answerButtons)
        button.onclick = () => void setAnswer(button.dataset.atypical!);
    $("atypical-close").onclick = dock;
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
        receive(roundToken: string, roundOptions: Option[], roundAsked: Asked) {
            token = roundToken;
            receipt = "";
            asked = roundAsked;
            picked = null;
            options = roundOptions;
            renderOptions();
        },
    };
}

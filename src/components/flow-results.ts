import { CONFIG, ROUTES } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, post, setSource, statText, type Stats } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

export type Mark = "human" | "ai" | "same" | "dim";

export const marks = (ids: string[], human: string | null, ai: string): Mark[] =>
    ids.map((id) => (id === human ? (id === ai ? "same" : "human") : id === ai ? "ai" : "dim"));

let charts: IntersectionObserver | undefined;

function showStats(data: Stats, labels: FlowCopy) {
    const section = $("stats");
    const value = (path = "") =>
        path
            .split(".")
            .reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], data) as
            number | null;
    const language = document.documentElement.lang;
    for (const el of section.querySelectorAll<HTMLElement>("[data-count]"))
        el.textContent = statText(value(el.dataset.count), language, false);
    for (const el of section.querySelectorAll<HTMLElement>("[data-share]"))
        el.textContent = statText(value(el.dataset.share), language, true);
    section.hidden = false;
    charts?.disconnect();
    charts = new IntersectionObserver((entries, observer) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        void import("./flow-chart.ts").then((m) => m.draw(data, labels, language));
    });
    charts.observe(section);
}

export function bindResults(labels: FlowCopy, returnToComposer: (restart: boolean) => void) {
    const clipboard = createClipboard(labels);
    let token = "";
    let options: Option[] = [];
    let picked: Option | null = null;
    let sending = false;
    let ended = false;
    let receipt = "";
    let saved = false;

    async function persist(atypical: string | null, beacon = false) {
        if (!receipt || saved) return 0;
        saved = true;
        const body = { receipt, atypical };
        if (beacon) {
            navigator.sendBeacon(
                ROUTES.answers,
                new Blob([JSON.stringify(body)], { type: "application/json" }),
            );
            return 0;
        }
        const { status } = await post(ROUTES.answers, body).catch(() => ({ status: 0 }));
        if (status !== 200) saved = false;
        return status;
    }

    function renderOptions() {
        const tile = $<HTMLTemplateElement>("tile").content.firstElementChild!;
        $("options").replaceChildren(
            ...options.map((o, i) => {
                const cell = tile.cloneNode(true) as HTMLElement;
                cell.dataset.id = o.asset_id;
                for (const img of cell.querySelectorAll("img")) img.src = o.url;
                const image = cell.querySelector<HTMLImageElement>(".tile img")!;
                image.alt = o.alt;
                image.id = `option-${i}`;
                cell.querySelector(".pick")!.setAttribute("aria-describedby", image.id);
                for (const button of cell.querySelectorAll(".tile, .pick"))
                    button.addEventListener("click", () => choose(o));
                cell.querySelector("[data-tool=copy]")!.addEventListener("click", () =>
                    clipboard.copy(o),
                );
                cell.querySelector("[data-tool=full]")!.addEventListener("click", () =>
                    import("./flow-media.ts").then((m) => m.openViewer(o, cell, labels, clipboard)),
                );
                setSource(cell.querySelector("a")!, o.url, labels.source);
                return cell;
            }),
        );
        ended = false;
        $("choices").classList.remove("picked");
        $("none").hidden = false;
        $("again").hidden = $("atypical").hidden = $("random").hidden = $("stats").hidden = true;
    }

    function choose(o: Option | null) {
        if (sending || ended || $("choices").hidden) return;
        picked = o;
        hide();
        if (o) void clipboard.copy(o);
        void submitChoice(o?.asset_id ?? "none");
    }

    async function submitChoice(id: string) {
        sending = true;
        const edit = $<HTMLButtonElement>("edit");
        edit.disabled = true;
        try {
            const { status, data } = await post(ROUTES.choices, { token, asset_id: id });
            if (status === 410) {
                notify(labels.expired, true, { label: labels.again, run: restart }, "restart");
                return;
            }
            if (status !== 200 || typeof data.ai_pick !== "string" || !data.stats || !data.receipt)
                throw new Error(String(status));
            receipt = data.receipt;
            saved = false;
            renderEnd(data.ai_pick, data.stats);
        } catch {
            notify(labels.retry, true);
        } finally {
            sending = false;
            edit.disabled = false;
        }
    }

    function renderEnd(aiPick: string, data: Stats) {
        ended = true;
        const ids = options.map((o) => o.asset_id);
        const tileMarks = marks(ids, picked?.asset_id ?? null, aiPick);
        const grid = $("options");
        const cells = [...grid.querySelectorAll<HTMLElement>(".cell")];
        cells.forEach((cell, index) => {
            cell.dataset.mark = tileMarks[index];
            const tile = cell.querySelector("button")!;
            tile.setAttribute("aria-disabled", "true");
            tile.tabIndex = -1;
            const pick = cell.querySelector<HTMLButtonElement>(".pick")!;
            pick.setAttribute(
                "aria-pressed",
                String(cell.dataset.mark === "human" || cell.dataset.mark === "same"),
            );
            pick.disabled = true;
            for (const tool of cell.querySelectorAll<HTMLElement>("[data-tool]"))
                tool.hidden = false;
        });
        const ai = options.find((o) => o.asset_id === aiPick);
        const lead = picked ?? ai ?? options[0];
        const leadCell = cells.find((cell) => cell.dataset.id === lead?.asset_id);
        if (leadCell) grid.insertBefore(leadCell, grid.firstChild);
        $("choices").classList.add("picked");
        $("random").hidden = !!ai;
        const summary = $("summary");
        if (ai && ai !== picked) {
            const description = document.createElement("span");
            description.lang = CONFIG.CATALOGUE_LANGUAGE;
            description.textContent = ai.alt;
            summary.replaceChildren(`${labels.aiPick}: `, description);
        } else summary.textContent = ai ? labels.match : labels.random;
        $("none").hidden = true;
        $("again").hidden = $("atypical").hidden = false;
        $("end-title").focus();
        showStats(data, labels);
    }

    function leave(restartFlow: boolean) {
        if (sending) return;
        void persist(null);
        picked = null;
        returnToComposer(restartFlow);
    }
    const restart = () => leave(true);

    $("none").addEventListener("click", () => choose(null));
    $("viewer-close").addEventListener("click", () => $<HTMLDialogElement>("viewer").close());
    addEventListener("pagehide", () => persist(null, true));
    $("edit").addEventListener("click", () => leave(false));
    $("again").addEventListener("click", restart);
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-atypical]"))
        b.addEventListener("click", async () => {
            const roundToken = token;
            hide();
            const status = await persist(b.dataset.atypical ?? null);
            if (roundToken !== token || $("choices").hidden || !ended) return;
            if (status === 200) {
                const hadFocus = $("atypical").contains(document.activeElement);
                $("atypical").hidden = true;
                if (hadFocus) $("stats-title").focus();
                notify(labels.saved);
            } else notify(labels.retry, true);
        });

    return {
        get busy() {
            return sending;
        },
        reset() {
            void persist(null);
            picked = null;
        },
        receive(roundToken: string, roundOptions: Option[]) {
            token = roundToken;
            options = roundOptions;
            receipt = "";
            renderOptions();
        },
    };
}

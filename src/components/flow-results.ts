import { CONFIG, ROUTES } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, post, setError } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

export type Mark = "human" | "ai" | "same" | "dim";

export const marks = (ids: string[], human: string | null, ai: string): Mark[] =>
    ids.map((id) => (id === human ? (id === ai ? "same" : "human") : id === ai ? "ai" : "dim"));

export const statText = (value: number | null | undefined, language: string, share: boolean) =>
    value == null
        ? "—"
        : new Intl.NumberFormat(language, share ? { style: "percent" } : {}).format(
              share ? value / 100 : value,
          );

type Stats = Record<string, number | null | Record<string, number | null>>;

async function showStats() {
    const data = (await fetch(ROUTES.stats)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)) as Stats | null;
    const section = $("stats");
    if (!data || $("end").hidden) return;
    const value = (path = "") =>
        path.split(".").reduce<unknown>((o, k) => (o as Stats | null)?.[k], data) as number | null;
    const language = document.documentElement.lang;
    for (const el of section.querySelectorAll<HTMLElement>("[data-count]"))
        el.textContent = statText(value(el.dataset.count), language, false);
    for (const el of section.querySelectorAll<HTMLElement>("[data-share]"))
        el.textContent = statText(value(el.dataset.share), language, true);
    for (const el of section.querySelectorAll<HTMLElement>("[data-bar]"))
        el.style.width = `${value(el.dataset.bar) ?? 0}%`;
    section.hidden = false;
}

export function bindResults(
    labels: FlowCopy,
    requestRound: () => void,
    returnToComposer: (restart: boolean) => void,
) {
    const clipboard = createClipboard(labels);
    let token = "";
    let options: Option[] = [];
    let picked: Option | null = null;
    let pending: string | null = null;
    let sending = false;

    function setPicked(option: Option | null) {
        picked = option;
        clipboard.select(option);
    }

    function renderOptions() {
        const tile = $<HTMLTemplateElement>("tile").content.firstElementChild!;
        $("options").replaceChildren(
            ...options.map((o) => {
                const cell = tile.cloneNode(true) as HTMLElement;
                const img = cell.querySelector("img")!;
                img.src = o.url;
                img.alt = o.alt;
                cell.querySelector("button")!.addEventListener("click", () => choose(o));
                const source = cell.querySelector("a")!;
                const host = new URL(o.source_url).hostname;
                source.href = o.source_url;
                source.textContent = host;
                source.setAttribute("aria-label", `${labels.source}: ${host}`);
                return cell;
            }),
        );
        $("none").hidden = false;
        $("choice-actions").hidden = true;
        $("end").hidden = $("random").hidden = $("stats").hidden = true;
        $("again").classList.remove("strong");
    }

    function choose(o: Option | null) {
        if (sending || pending !== null || $("choices").hidden || !$("end").hidden) return;
        setPicked(o);
        if (o) clipboard.copyImage(o);
        submitChoice(o?.asset_id ?? "none");
    }

    async function submitChoice(id: string) {
        if (sending) return;
        sending = true;
        const edit = $<HTMLButtonElement>("edit");
        const again = $<HTMLButtonElement>("again");
        edit.disabled = again.disabled = true;
        pending = id;
        setError("choice", "");
        try {
            const { status, data } = await post(ROUTES.choices, { token, asset_id: id });
            if (status === 410) {
                setError("choice", labels.expired);
                $("choice-actions").hidden = false;
                $("retry-choice").hidden = true;
                return;
            }
            if (status === 409) {
                setPicked(options.find((o) => o.asset_id === data.human_pick) ?? null);
                $("copy-status").textContent = data.error ?? labels.retry;
                $("copy-again").hidden = !picked;
            } else if (status !== 200) throw new Error(String(status));
            if (typeof data.ai_pick !== "string") throw new Error("Invalid choice response");
            pending = null;
            renderEnd(data.ai_pick);
        } catch {
            setError("choice", labels.retry);
            $("choice-actions").hidden = false;
            $("retry-choice").hidden = false;
        } finally {
            sending = false;
            edit.disabled = again.disabled = false;
        }
    }

    function renderEnd(aiPick: string) {
        const tileMarks = marks(
            options.map((o) => o.asset_id),
            picked?.asset_id ?? null,
            aiPick,
        );
        $("options")
            .querySelectorAll<HTMLElement>(".cell")
            .forEach((cell, index) => {
                cell.dataset.mark = tileMarks[index];
                const tile = cell.querySelector("button")!;
                tile.setAttribute("aria-disabled", "true");
                tile.tabIndex = -1;
            });
        const ai = options.find((o) => o.asset_id === aiPick);
        $("random").hidden = !!ai;
        const summary = $("summary");
        if (ai && ai !== picked) {
            const description = document.createElement("span");
            description.lang = CONFIG.CATALOGUE_LANGUAGE;
            description.textContent = ai.alt;
            summary.replaceChildren(`${labels.aiPick}: `, description);
        } else summary.textContent = ai ? labels.match : labels.random;
        $("none").hidden = $("choice-actions").hidden = true;
        $("atypical").hidden = false;
        $("atypical-thanks").textContent = "";
        $("end").hidden = false;
        $("again").classList.add("strong");
        $("end-title").focus();
        void showStats();
    }

    $("none").addEventListener("click", () => choose(null));
    $("retry-choice").addEventListener("click", () => pending && submitChoice(pending));
    $("fresh").addEventListener("click", () => requestRound());
    $("copy-again").addEventListener("click", () => picked && clipboard.copyImage(picked));
    $("edit").addEventListener("click", () => {
        if (sending) return;
        pending = null;
        setPicked(null);
        returnToComposer(false);
    });
    $("again").addEventListener("click", () => {
        if (sending) return;
        pending = null;
        setPicked(null);
        returnToComposer(true);
    });
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-atypical]"))
        b.addEventListener("click", async () => {
            const roundToken = token;
            const { status } = await post(ROUTES.choices, {
                token,
                asset_id: picked?.asset_id ?? "none",
                atypical: b.dataset.atypical,
            }).catch(() => ({ status: 0 }));
            if (roundToken !== token || $("choices").hidden || $("end").hidden) return;
            if (status === 200) {
                const hadFocus = $("atypical").contains(document.activeElement);
                $("atypical").hidden = true;
                $("atypical-thanks").textContent = labels.saved;
                if (hadFocus) $("atypical-thanks").focus();
            } else $("atypical-thanks").textContent = labels.retry;
        });

    return {
        get sending() {
            return sending;
        },
        reset() {
            setPicked(null);
            pending = null;
        },
        receive(roundToken: string, roundOptions: Option[]) {
            token = roundToken;
            options = roundOptions;
            clipboard.prefetch(options);
            renderOptions();
        },
    };
}

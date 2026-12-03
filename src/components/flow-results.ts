import { CONFIG, ROUTES } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, post, setError } from "./flow-browser.ts";
import { createClipboard } from "./flow-clipboard.ts";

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
                const figure = tile.cloneNode(true) as HTMLElement;
                const img = figure.querySelector("img")!;
                img.src = o.url;
                img.alt = o.alt;
                figure.querySelector("button")!.addEventListener("click", () => choose(o));
                const source = figure.querySelector("a")!;
                source.href = o.source_url;
                source.textContent = `${labels.source}: ${new URL(o.source_url).hostname}`;
                return figure;
            }),
        );
        $("none").hidden = false;
        $("choice-actions").hidden = true;
        $("summary").hidden = $("end").hidden = true;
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
        edit.disabled = true;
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
            edit.disabled = false;
        }
    }

    function renderEnd(aiPick: string) {
        const ai = options.find((o) => o.asset_id === aiPick);
        const human = picked;
        $("options")
            .querySelectorAll("button")
            .forEach((tile, index) => {
                const option = options[index];
                tile.querySelector<HTMLElement>(".human-pick")!.hidden = human !== option;
                tile.querySelector<HTMLElement>(".ai-pick")!.hidden = ai !== option;
                tile.querySelector<HTMLElement>(".copy-badge")!.hidden = true;
                tile.setAttribute("aria-disabled", "true");
                tile.tabIndex = -1;
            });
        const summary = $("match");
        if (ai && human !== ai) {
            const description = document.createElement("span");
            description.lang = CONFIG.CATALOGUE_LANGUAGE;
            description.textContent = ai.alt;
            summary.replaceChildren(`${labels.aiPick}: `, description);
        } else summary.textContent = ai ? labels.match : labels.random;
        $("human-key").hidden = !human;
        $("ai-key").hidden = !ai;
        $("none").hidden = $("choice-actions").hidden = true;
        $("atypical").hidden = false;
        $("atypical-thanks").textContent = "";
        $("summary").hidden = $("end").hidden = false;
        $("end-title").focus();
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

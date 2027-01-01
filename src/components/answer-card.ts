import type { Stats } from "../lib/chart-data.ts";
import { ANSWER_URL, CONFIG } from "../lib/config.ts";
import { change, profile, type Profile } from "../lib/profile.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, isStats, notify, post } from "./flow-browser.ts";

let override: Profile["answer"] | undefined;
let pending = false;

export const preference = () => {
    if (override !== undefined) return override ?? undefined;
    const { answer } = profile();
    return CONFIG.ATYPICAL.find((known) => known === answer);
};

type Card = {
    copy: Pick<FlowCopy, "retry" | "expired" | "tabOnly">;
    owed(answer: string): { receipt: string; answered: boolean }[];
    saved(stats: Stats): void;
    settled?(): void;
    batch?(): number;
};

const answerButtons = () => document.querySelectorAll<HTMLButtonElement>("[data-atypical]");
const dock = () => {
    if (document.activeElement === $("atypical-close"))
        answerButtons()[0]?.focus({ preventScroll: true });
    $("atypical").classList.remove("floating");
};
const showAnswer = (answer: string | undefined) => {
    $("atypical").classList.toggle("floating", answer === undefined);
    for (const button of answerButtons())
        button.ariaPressed = String(button.dataset.atypical === answer);
    $("forget-answer").hidden = answer === undefined;
};

async function setAnswer(on: Card, answer: Profile["answer"]) {
    if (pending) return;
    const atypical = $("atypical");
    const batch = on.batch?.();
    const fresh = () => batch === on.batch?.();
    let expired = false;
    try {
        if (answer !== null && on.owed(answer).length) {
            pending = true;
            atypical.setAttribute("aria-busy", "true");
            let failed = false;
            for (let todo = on.owed(answer); todo.length && !failed; todo = on.owed(answer)) {
                const replies = await Promise.all(
                    todo.map(async (r) => {
                        const { status, data } = await post(ANSWER_URL, {
                            receipt: r.receipt,
                            atypical: answer,
                        });
                        if (status === 410) r.answered = expired = true;
                        if (status !== 200 || !isStats(data.stats))
                            return status === 200 ? 500 : status;
                        r.answered = true;
                        on.saved(data.stats);
                        return status;
                    }),
                );
                failed = replies.some((status) => status !== 200 && status !== 410);
            }
            if (fresh()) on.settled?.();
            if (failed) throw new Error();
        }
        override = undefined;
        if (!change({ answer })) {
            override = answer;
            notify(on.copy.tabOnly, true);
        }
        if (fresh()) showAnswer(answer ?? undefined);
        if (expired && fresh()) notify(on.copy.expired, true);
    } catch {
        if (fresh()) notify(on.copy.retry, true);
    } finally {
        pending = false;
        atypical.removeAttribute("aria-busy");
    }
}

export function bindCard(on: Card) {
    const atypical = $("atypical");
    const away = new IntersectionObserver(
        ([e]) =>
            e &&
            atypical.classList.toggle(
                "away",
                !e.isIntersecting && e.boundingClientRect.bottom <= 0,
            ),
    );
    for (const button of answerButtons())
        button.onclick = () => void setAnswer(on, button.dataset.atypical as Profile["answer"]);
    $("atypical-close").onclick = dock;
    atypical.onkeydown = (e) => void (e.key === "Escape" && dock());
    $("forget-answer").onclick = () => {
        void setAnswer(on, null);
        dock();
        answerButtons()[0]?.focus();
    };

    return {
        show(open: boolean, lead?: Element) {
            atypical.hidden = !open;
            away.disconnect();
            if (!open) return;
            showAnswer(preference());
            if (lead) away.observe(lead);
        },
        answer: (value: Profile["answer"]) => setAnswer(on, value),
    };
}

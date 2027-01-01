import { LIFE, LIFE_URL } from "../lib/config.ts";
import { profile, record } from "../lib/profile.ts";
import { preference, type bindCard } from "./answer-card.ts";
import { $, hide, notify, post, query, str } from "./flow-browser.ts";

type State = { day: number; name?: string; cells?: string; dies: number; round: string };
type Card = ReturnType<typeof bindCard>;

export const given: { receipt: string; answered: boolean }[] = [];

const row = $("life");
const faded = query(row, "pre :first-child");
const alive = query(row, "pre :last-child");
const title = query(row, "strong");
const sentence = query(row, "p");
const button = query<HTMLButtonElement>(row, "button");
let shown: State | undefined;
let busy = false;

const signed = (day: number) =>
    (profile().log.findLast((entry) => entry.what === "life")?.day ?? -1) >= day;

function draw(state: State, thanks = signed(state.day)) {
    const { name = "", cells = "", dies } = state;
    const share = Math.min(1, (dies - Date.now()) / LIFE.fullMs);
    const cut = Math.round(cells.length * (1 - share));
    const date = new Date(dies - 1).toLocaleDateString(document.documentElement.lang, {
        day: "numeric",
        month: "long",
    });
    shown = state;
    row.toggleAttribute("data-on", !!name);
    faded.textContent = cells.slice(0, cut).replace(/\S/g, "·");
    alive.textContent = cells.slice(cut);
    title.textContent = name;
    const text = row.dataset[thanks ? "thanks" : "fades"] ?? "";
    sentence.textContent = text.replace("{date}", date);
    button.hidden = thanks;
}

const ask = () =>
    post(LIFE_URL, {}).then(
        ({ status, data }) => status === 200 && draw(data as State),
        () => {},
    );

function question(card: Card, sent?: string) {
    const answer = preference();
    if (answer) {
        if (!sent) void card.answer(answer);
    } else if (!$("form").hidden) {
        row.insertAdjacentElement("afterend", $("atypical"));
        $("atypical").classList.remove("away");
        card.show(true);
    }
}

async function press(retry: string, card: Card) {
    if (busy || !shown) return;
    if (signed(shown.day)) return void (await ask());
    const { name = "", round: token } = shown;
    busy = true;
    hide();
    const atypical = preference();
    try {
        const { status, data } = await post(LIFE_URL, { token, atypical });
        if (status === 410) return void (await ask());
        if (status !== 200) throw new Error(String(status));
        record({ what: "life", name, day: Number(data.day) });
        const idle = [button, document.body].includes(document.activeElement as HTMLElement);
        draw(data as State, true);
        if (idle) sentence.focus();
        given.push({ receipt: str(data.receipt) ?? "", answered: !!atypical });
        question(card, atypical);
    } catch {
        notify(retry, true, { label: retry, run: () => void press(retry, card) });
    } finally {
        busy = false;
    }
}

export function bindLife(retry: string, card: Card) {
    const near = new IntersectionObserver(
        (entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            near.disconnect();
            void ask();
        },
        { rootMargin: LIFE.near },
    );
    near.observe(row);
    addEventListener("pageshow", (event) => event.persisted && near.observe(row));
    button.onclick = () => void press(retry, card);
}

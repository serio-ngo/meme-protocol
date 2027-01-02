import { CONFIG, PREF, SIGN } from "../lib/config.ts";
import { change, games, profile, type Logged } from "../lib/profile.ts";
import { born } from "../lib/score.ts";
import { leave, remove, returned, signedIn, signIn, start, sync, type Result } from "./account.ts";
import { bindCard } from "./answer-card.ts";
import { $, hide, notify, query } from "./flow-browser.ts";

type Copy = {
    retry: string;
    expired: string;
    tabOnly: string;
    done: string;
    sure: string;
    ended: string;
    unsaved: string;
    of: string;
    hit: string;
    miss: string;
    off: string;
    what: Record<Logged["what"], string>;
    words: Record<string, string>;
};

const copy = JSON.parse($("copy").textContent ?? "") as Copy;
const language = document.documentElement.lang;
const form = $<HTMLFormElement>("save");
const user = $<HTMLInputElement>("user");
const history = $<HTMLDetailsElement>("history");
const account = $("account");
const card = bindCard({ copy, owed: () => [], saved() {} });
let queue: Promise<unknown> = Promise.resolve();

const element = (tag: string, ...content: (string | Node)[]) => {
    const node = document.createElement(tag);
    node.replaceChildren(...content);
    return node;
};

const polish = (text: string) => Object.assign(element("span", text), { lang: "pl" });

const number = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });

function show(block: string, values: Record<string, number | string | undefined>) {
    const section = query(document.body, `[data-block="${block}"]`);
    for (const [key, value] of Object.entries(values)) {
        const cell = query(section, `[data-value="${key}"]`);
        cell.textContent = typeof value === "number" ? number(value) : (value ?? "");
        (cell.parentElement as HTMLElement).hidden = value === undefined;
    }
    const filled = Object.values(values).some((value) => typeof value === "number" && value > 0);
    query(section, "dl").hidden = !filled;
    query(section, "p").hidden = filled;
}

const of = <W extends Logged["what"]>(...what: W[]) =>
    profile().log.filter((entry): entry is Extract<Logged, { what: W }> =>
        (what as string[]).includes(entry.what),
    );

function renderBlocks() {
    const picks = of("pick");
    const compared = picks.filter((entry) => entry.same !== null);
    show("memes", {
        searches: of("search").length,
        picks: picks.length,
        same: `${compared.filter((entry) => entry.same).length} ${copy.of} ${compared.length}`,
        copies: of("copyImage", "copyLink").length,
        downloads: of("downloadStarted").length,
        shares: of("nativeShareCompleted").length,
    });

    const played = games();
    const off = played.reduce((sum, game) => sum + game.off, 0);
    show("times", {
        games: played.length,
        hits: played.filter((game) => game.hit).length,
        average: played.length ? off / played.length : undefined,
        likes: of("like").length,
        born: played.length >= SIGN.born.games ? born(played).join("–") : undefined,
    });

    const signs = of("life");
    show("life", { given: signs.length, last: signs.at(-1)?.name });

    const converted = of("convert");
    const count = (kind: string) => converted.filter((entry) => entry.kind === kind).length;
    show("ascii", { images: count("image"), gifs: count("gif"), videos: count("video") });
}

function details(entry: Logged): (string | Node | undefined)[] {
    const word = (key: string) => copy.words[key];
    switch (entry.what) {
        case "search":
            return [word(entry.media), word(entry.from)];
        case "pick": {
            const same = entry.same === null ? undefined : entry.same ? "match" : "different";
            return [word(entry.media), word(entry.set), same && word(same)];
        }
        case "game":
            return [
                polish(entry.name),
                entry.from === entry.to ? `${entry.from}` : `${entry.from}–${entry.to}`,
                entry.hit ? copy.hit : copy.miss,
                `${copy.off}: ${entry.off}`,
            ];
        case "like":
        case "life":
            return [polish(entry.name)];
        case "convert":
            return [word(entry.kind)];
        default:
            return [word(entry.media)];
    }
}

function renderHistory() {
    if (!history.open) return;
    query(history, "ol").replaceChildren(
        ...profile()
            .log.toReversed()
            .map((entry) => {
                const at = new Date(entry.at);
                const time = element(
                    "time",
                    at.toLocaleString(language, { dateStyle: "medium", timeStyle: "short" }),
                );
                time.setAttribute("datetime", at.toISOString());
                const item = element("li", time, " ", element("b", copy.what[entry.what]));
                for (const part of details(entry))
                    if (part !== undefined) (item as ParentNode).append(" · ", part);
                return item;
            }),
    );
}

function render() {
    const { user: name } = profile();
    user.defaultValue = name;
    $("stop").hidden = !name;
    card.show(true);
    renderBlocks();
    renderHistory();
    const signed = signedIn();
    $("signed-in").hidden = !signed;
    $("signed-out").hidden = signed;
}

function once(run: () => Promise<Result | void>, then = () => {}) {
    const signed = signedIn();
    account.ariaBusy = "true";
    const turn = queue.then(async () => {
        if (!signed || signedIn()) {
            hide();
            const result = await run().catch(() => false);
            render();
            if (result === false) notify(copy.retry, true);
            else if (result === "expired") notify(copy.ended, true);
            else then();
        }
        if (queue === turn) account.ariaBusy = null;
    });
    queue = turn;
}

function rename(name: string) {
    if (!change({ user: name })) return notify(copy.unsaved, true);
    notify(copy.done);
    render();
    form.reset();
}

form.onsubmit = (event) => {
    event.preventDefault();
    rename(user.value.trim());
};
$("stop").onclick = () => {
    rename("");
    user.focus();
};
history.ontoggle = renderHistory;
$("sign-in").onclick = () => once(signIn);
$("leave").onclick = () =>
    once(leave, () => {
        form.reset();
        $("account-title").focus();
    });
$("remove").onclick = () => {
    if (!confirm(copy.sure)) return;
    once(remove, () => {
        form.reset();
        notify(copy.done);
        query(document.body, "h1").focus();
    });
};
$("export").onclick = () => {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(profile())], { type: "application/json" }),
    );
    Object.assign(document.createElement("a"), { href: url, download: "znak.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
};
addEventListener("storage", (event) => {
    if (event.key === PREF.profile || event.key === PREF.account) render();
});
addEventListener("pageshow", (event) => event.persisted && render());

render();
once(async () => {
    const back = await returned();
    if (signedIn()) start();
    return back === undefined ? sync() : back;
});

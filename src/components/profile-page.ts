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
    for (const part of content)
        node.appendChild(typeof part === "string" ? document.createTextNode(part) : part);
    return node;
};

const polish = (text: string) => Object.assign(element("span", text), { lang: "pl" });

const number = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });

function block(name: string, rows: [string, string | Node][]) {
    const section = query(document.body, `[data-block="${name}"]`);
    const list = query(section, "dl");
    list.replaceChildren(
        ...rows.flatMap(([label, value]) => [element("dt", label), element("dd", value)]),
    );
    list.hidden = !rows.length;
    query(section, "p").hidden = !!rows.length;
}

const of = <W extends Logged["what"]>(...what: W[]) =>
    profile().log.filter((entry): entry is Extract<Logged, { what: W }> =>
        (what as string[]).includes(entry.what),
    );

const row = (key: string, value: number | string): [string, string] => [
    copy.words[key] ?? key,
    typeof value === "number" ? number(value) : value,
];

function renderMemes() {
    const searches = of("search");
    const picks = of("pick");
    const copies = of("copyImage", "copyLink");
    const downloads = of("downloadStarted");
    const shares = of("nativeShareCompleted");
    const compared = picks.filter((entry) => entry.same !== null);
    const memes = [searches, picks, copies, downloads, shares].some((list) => list.length);
    block(
        "memes",
        memes
            ? [
                  row("searches", searches.length),
                  row("picks", picks.length),
                  row(
                      "same",
                      `${compared.filter((entry) => entry.same).length} ${copy.of} ${compared.length}`,
                  ),
                  row("copies", copies.length),
                  row("downloads", downloads.length),
                  row("shares", shares.length),
              ]
            : [],
    );
}

function renderBlocks() {
    renderMemes();

    const played = games();
    const likes = of("like");
    const mean = played.reduce((sum, game) => sum + game.off, 0) / played.length;
    block(
        "times",
        played.length || likes.length
            ? [
                  row("games", played.length),
                  row("hits", played.filter((game) => game.hit).length),
                  ...(played.length ? [row("average", mean)] : []),
                  row("likes", likes.length),
                  ...(played.length >= SIGN.born.games
                      ? [row("born", born(played).join("–"))]
                      : []),
              ]
            : [],
    );

    const signs = of("life");
    const last = signs.at(-1);
    block(
        "life",
        last ? [row("given", signs.length), [copy.words.last ?? "", polish(last.name)]] : [],
    );

    const converted = of("convert");
    block(
        "ascii",
        converted.length
            ? (["image", "gif", "video"] as const).map((kind) =>
                  row(`${kind}s`, converted.filter((entry) => entry.kind === kind).length),
              )
            : [],
    );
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
                const time = element(
                    "time",
                    new Date(entry.at).toLocaleString(language, {
                        dateStyle: "medium",
                        timeStyle: "short",
                    }),
                );
                time.setAttribute("datetime", new Date(entry.at).toISOString());
                const parts = details(entry)
                    .filter((part) => part !== undefined)
                    .flatMap((part) => [" · ", part]);
                return element("li", time, " ", element("b", copy.what[entry.what]), ...parts);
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
    $("signed-out").hidden = signed || !account.dataset.client;
}

function once(run: () => Promise<Result | void>, then = () => {}) {
    account.ariaBusy = "true";
    const turn = queue.then(async () => {
        hide();
        const result = await run().catch(() => false);
        render();
        if (result === false) notify(copy.retry, true);
        else if (result === "expired") notify(copy.ended, true);
        else then();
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
$("sign-in").onclick = () => once(() => signIn(account.dataset.client ?? ""));
$("leave").onclick = () =>
    once(leave, () => {
        form.reset();
        $("account-title").focus();
    });
$("remove").onclick = () => {
    if (!confirm(copy.sure)) return;
    const signed = signedIn();
    const erase = async () => (signed && !signedIn() ? "expired" : remove());
    once(erase, () => {
        form.reset();
        notify(copy.done);
        query(document.body, "h1").focus();
    });
};
$("export").onclick = () => {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(profile())], { type: "application/json" }),
    );
    Object.assign(document.createElement("a"), { href: url, download: "znak-profil.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
};
addEventListener("storage", (event) => {
    if (event.key === PREF.profile || event.key === PREF.account) render();
});

render();
once(async () => {
    const back = await returned();
    if (signedIn()) start();
    return back === undefined ? sync() : back;
});

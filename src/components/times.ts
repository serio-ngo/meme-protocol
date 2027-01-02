import { paint, raster } from "../ascii/index.ts";
import {
    ANSWER_URL,
    ASCII,
    CHOICE_URL,
    DEFAULT_LANGUAGE,
    LIKE_URL,
    PLAY_URL,
    PREF,
    SIGN,
    SIGN_URL,
} from "../lib/config.ts";
import { remember, restore } from "../lib/preferences.ts";
import { change, games, profile, record } from "../lib/profile.ts";
import { born, names, nextYear, score } from "../lib/score.ts";
import type { Sign } from "../lib/signs.ts";
import { bindCard, preference } from "./answer-card.ts";
import { $, hide, notify, post, query, str } from "./flow-browser.ts";

type Play = {
    sharpened?: number;
    known?: boolean;
    pick?: number;
    from?: number;
    at?: number;
    saved?: boolean;
    liked?: boolean;
    token?: string;
    receipt?: string;
    answered?: boolean;
};
type Unsent = { token: string; pick: number; from: number; sharpened?: number; answer?: string };
type Made = Sign & { play: Play };
type State = {
    day: number;
    play: Play;
    next: Made[];
    unsent: Unsent[];
};
type Best = { user: string; score: number };

const data = JSON.parse($("game").textContent ?? "") as {
    day: number;
    sign: Sign;
    board: Best[];
    copy: Record<
        | "retry"
        | "expired"
        | "again"
        | "loading"
        | "done"
        | "next"
        | "tabOnly"
        | "when"
        | "peak"
        | "sharpen"
        | "shared"
        | "copied"
        | "aiPick",
        string
    >;
};
const { copy, day } = data;
const stored = restore<State>(PREF.times, { day, play: {}, next: [], unsent: [] });
const state: State = {
    day: stored.day,
    play: stored.play,
    next: stored.next,
    unsent: stored.unsent,
};
if (state.day !== day) Object.assign(state, { day, play: {} });
state.next = state.next.filter((s) => !s.play.at && !("token" in s)).slice(0, 1);

const decoded = new Map<string, Uint8ClampedArray>();
const slider = $<HTMLInputElement>("from");
const form = $<HTMLFormElement>("save");
const user = $<HTMLInputElement>("user");
const busy = new Set<"next" | "save" | "like" | "share">();

let made: Made | undefined;
let failed = false;
let empty = false;
let drawn = "";

const sign = () => made ?? data.sign;
const play = () => made?.play ?? state.play;
const store = () => remember(PREF.times, JSON.stringify(state));
const width = () => sign().to - sign().from + 1;
const years = (from: number, wide: number) =>
    wide === 1 ? `${from}` : `${from}–${from + wide - 1}`;
const tile = SIGN.tile.map((v, i) => [i, [v, v, v]] as const);
const preset = (cols: number) => ({
    ...ASCII.versions.asciiMono,
    cols,
    tile: cols < SIGN.cols[2] ? undefined : tile,
});
const frame = (rgba: Uint8ClampedArray, cols: number) =>
    raster(rgba, SIGN.svg[0], SIGN.svg[1], preset(cols));
const points = (p: { pick: number; from: number; sharpened?: number }) =>
    score(p.pick, Math.abs(p.from - sign().from), width(), p.sharpened);
const known = (p: Play) => !!p.known || p.pick !== undefined || p.from !== undefined;

function streak() {
    let [run, best] = [0, 0];
    for (const { hit } of games()) best = Math.max(best, (run = hit ? run + 1 : 0));
    return [run, best] as const;
}

async function decode(svg: string) {
    const known = decoded.get(svg);
    if (known) return known;
    const img = new Image();
    img.src = "data:image/svg+xml," + encodeURIComponent(svg);
    await img.decode();
    const [w, h] = SIGN.svg;
    const sheet = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const context = sheet.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("canvas");
    context.drawImage(img, 0, 0, w, h);
    const rgba = context.getImageData(0, 0, w, h).data;
    decoded.set(svg, rgba);
    return rgba;
}

function draw() {
    const p = play();
    const { svg, text } = sign();
    const canvas = $<HTMLCanvasElement>("picture");
    canvas.ariaLabel = p.at ? (text[0] ?? "") : $("what").textContent;
    canvas.lang = p.at ? DEFAULT_LANGUAGE : document.documentElement.lang;
    canvas.toggleAttribute("data-full", !!p.at);
    const cols = p.at ? SIGN.cols[3] : (SIGN.cols[1 + (p.sharpened ?? 0)] ?? SIGN.cols[3]);
    const rgba = decoded.get(svg);
    if (!rgba || drawn === cols + svg) return;
    drawn = cols + svg;
    const picture = paint(frame(rgba, cols), preset(cols), 1);
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas
        .getContext("2d")
        ?.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
}

function renderNames() {
    const p = play();
    const ai = sign().ai?.pick;
    const buttons = $("names").querySelectorAll("button");
    names(sign().text).forEach(([stored, name], i) => {
        const button = buttons[i];
        if (!button) return;
        const mine = p.pick === stored;
        const right = stored === 0 && (mine || !!p.at);
        const wrong = stored !== 0 && mine;
        const missed = p.pick !== undefined && p.pick !== 0;
        button.dataset.pick = String(stored);
        const label = query(button, ".name");
        if (label.textContent !== name) label.textContent = name;
        button.ariaDisabled = p.pick === undefined ? null : "true";
        if (right || wrong) button.dataset.mark = right ? "right" : "wrong";
        else delete button.dataset.mark;
        query(button, ".mine").hidden = !mine;
        query(button, ".ai").hidden = ai !== stored || !(p.at || missed);
        query(button, ".right").hidden = !right;
        query(button, ".wrong").hidden = !wrong;
    });
}

function renderYears() {
    const from = play().from;
    const chosen = Number(slider.value);
    const wide = width();
    $("when").textContent = wide === 1 ? copy.when : copy.peak;
    const [first, last] = SIGN.years;
    const done = ((chosen - first) / (Number(slider.max) - first)) * 100;
    slider.parentElement?.style.setProperty("--a-value", String(done));
    $("window").textContent = years(chosen, wide);
    slider.setAttribute("aria-valuetext", years(chosen, wide));
    $("slider").hidden = from !== undefined;
    $("scale").hidden = from === undefined;
    if (from === undefined) return;
    const rows = { was: sign().from, you: from, ai: sign().ai?.from };
    const shown: string[] = [];
    const axis = Array<string>(last - first + 1).fill("-");
    Object.entries(rows).forEach(([who, start], i) => {
        const row = query($("scale"), `[data-row="${who}"]`);
        const point = query(row, ".at");
        const when = query(row, ".years");
        row.hidden = start === undefined;
        point.textContent = "";
        if (start === undefined) return;
        const mark = (shown[start - first] ??= SIGN.marks[i] ?? "");
        point.dataset.mark = point.textContent = mark;
        axis[start - first] = `<b data-mark="${mark}">${mark}</b>`;
        when.textContent = years(start, wide);
    });
    $("axis").innerHTML =
        `${axis.join("")}\n${first}${String(last).padStart(axis.length - String(first).length)}`;
}

function renderEnd() {
    const p = play();
    const s = sign();
    $("end").hidden = !p.at;
    if ($("atypical").hidden === !!p.at) card.show(!!p.at);
    if (!p.at || p.pick === undefined || p.from === undefined) return;
    const [name, when] = $("end-title").querySelectorAll("span");
    if (name) name.textContent = s.text[0] ?? "";
    if (when) when.textContent = years(s.from, width());
    $("note").textContent = s.text[4] ?? "";
    $("score").textContent = `${points({ ...p, pick: p.pick, from: p.from })} / 100`;
    $("ai-score").textContent = s.ai ? `${copy.aiPick} ${points(s.ai)}` : "";
    $("share").hidden = !!made;
    $("like").ariaPressed = String(!!p.liked);
    query($("like"), "span").textContent = String(s.likes);
    form.hidden = !!made || !!p.saved || !p.receipt || (busy.has("save") && !!profile().user);
    $("top").hidden = !!made || !data.board.length;
    $("board").replaceChildren(
        ...data.board.map((best) => {
            const row = document.createElement("li");
            row.value = data.board.findIndex((other) => other.score === best.score) + 1;
            row.textContent = `${best.user} `;
            row.appendChild(document.createElement("span")).textContent = String(best.score);
            return row;
        }),
    );
    const played = games();
    $("born").hidden = played.length < SIGN.born.games;
    query($("born"), "span").textContent = born(played).join("–");
    const next = $("next");
    const waiting = busy.has("next");
    next.textContent = waiting ? copy.loading : failed ? copy.retry : copy.next;
    next.ariaDisabled = waiting ? "true" : null;
    next.hidden = empty;
    $("tomorrow").hidden = !empty;
    const [run, best] = streak();
    $("run").textContent = String(run);
    $("record").textContent = String(best);
}

function renderAsk() {
    const p = play();
    const open = known(p);
    const price = SIGN.points.name;
    const used = p.sharpened ?? 0;
    $("ask").hidden = open;
    $("guess").hidden = !open;
    $("sharpen").hidden = used + 1 >= price.length;
    $("sharpen").textContent = copy.sharpen.replace(
        "{points}",
        String((price[used] ?? 0) - (price[used + 1] ?? 0)),
    );
}

function render() {
    renderAsk();
    renderNames();
    renderYears();
    renderEnd();
    $("stop").hidden = !!made || !profile().user;
    setTimeout(draw);
}

async function once(key: "next" | "save" | "like" | "share", run: () => Promise<void>) {
    if (busy.has(key)) return;
    busy.add(key);
    hide();
    try {
        await run();
    } catch {
        notify(copy.retry, true);
    } finally {
        busy.delete(key);
        render();
    }
}

async function send(path: string, body: object) {
    const reply = await post(path, body);
    if (reply.status === 410) {
        const reload = { label: copy.again, run: () => location.reload() };
        notify(copy.expired, true, reload, "restart");
    } else if (reply.status !== 200) throw new Error(String(reply.status));
    else return reply.data;
}

function reset() {
    const last = SIGN.years[1] - width() + 1;
    slider.max = String(last);
    slider.value = String(Math.round((SIGN.years[0] + last) / 2));
}

async function advance() {
    failed = false;
    render();
    const waiting = made ? undefined : state.next[0];
    const played = games();
    const reply = waiting
        ? { next: waiting }
        : await send(SIGN_URL, {
              year: nextYear(played),
              played: [...new Set(played.map((game) => game.name))].slice(-SIGN.played),
          }).catch(() => undefined);
    const coming = reply?.next as Made | null | undefined;
    empty = coming === null;
    const ready = coming && (await decode(coming.svg).catch(() => undefined));
    failed = !ready && !empty;
    if (empty) {
        render();
        return $("tomorrow").focus();
    }
    if (!coming || !ready) return;
    made = { ...coming, play: waiting?.play ?? {} };
    state.next = [made];
    store();
    reset();
    render();
    query(document.body, "h1").focus();
}

async function save(name: string) {
    const { receipt, saved } = state.play;
    if (saved || !receipt) return;
    const reply = await send(PLAY_URL, { receipt, user: name });
    if (!reply) return;
    state.play.saved = true;
    data.board = reply.board as Best[];
    store();
    notify(copy.done);
}

async function saveForm() {
    const before = profile().user;
    const name = user.value.trim();
    await save(name);
    if (!state.play.saved || profile().user !== before) return;
    change({ user: name });
}

function saveKnown() {
    const { user } = profile();
    if (user) void once("save", () => save(user));
}

async function deliver(entry: Unsent) {
    const { token, pick, from, sharpened } = entry;
    const agreed = () => (entry.answer === preference() ? entry.answer : undefined);
    const atypical = agreed();
    const body = { token, asset_id: String(pick), from, sharpened, atypical };
    const reply = await post(CHOICE_URL, body).catch(() => undefined);
    const again = { label: copy.retry, run: () => void deliver(entry) };
    const receipt = str(reply?.data.receipt);
    if (!reply || !(receipt || [400, 410].includes(reply.status)))
        return notify(copy.retry, true, again);
    const p = [state.play, ...state.next.map((s) => s.play)].find((p) => p.token === token);
    if (p && receipt) Object.assign(p, { receipt, answered: !!atypical });
    if (p === state.play) saveKnown();
    const late = !atypical && receipt ? agreed() : undefined;
    const lost =
        late &&
        !(await post(ANSWER_URL, { receipt, atypical: late }).then(
            ({ status }) => status === 200 || status === 410,
            () => false,
        ));
    if (lost) notify(copy.retry, true, again);
    else state.unsent = state.unsent.filter((u) => u.token !== token);
    if (p && late && !lost) p.answered = true;
    store();
    render();
}

const owes = (p: Play): p is Play & { receipt: string; answered: boolean } =>
    !!p.receipt && !p.answered;

const card = bindCard({
    copy,
    owed(answer) {
        const p = play();
        const entry = state.unsent.find((u) => u.token === p.token);
        if (entry) {
            entry.answer = answer;
            store();
        }
        return [p].filter(owes);
    },
    saved: store,
});

async function like() {
    const p = play();
    const s = sign();
    if (p.liked) return;
    const reply = await send(LIKE_URL, { sign: s.id });
    if (!reply) return;
    p.liked = true;
    s.likes = Number(reply.likes);
    record({ what: "like", name: s.text[0] ?? "" });
    store();
}

function answer(given: Pick<Play, "pick" | "from">) {
    const p = play();
    const s = sign();
    if ((given.pick === undefined ? p.from : p.pick) !== undefined) return;
    const first = p.pick === undefined && p.from === undefined;
    Object.assign(p, first && { token: s.round }, given);
    const done = p.pick !== undefined && p.from !== undefined;
    if (done) {
        p.at = Date.now();
        record({
            what: "game",
            name: s.text[0] ?? "",
            from: s.from,
            to: s.to,
            hit: p.pick === 0,
            off: Math.abs((p.from ?? 0) - s.from),
        });
    }
    if (done && p.token) {
        const { token } = p;
        const entry = {
            token,
            pick: Number(p.pick),
            from: Number(p.from),
            sharpened: p.sharpened,
            answer: preference(),
        };
        state.unsent.push(entry);
        void deliver(entry);
    }
    store();
    render();
    if (done) {
        $("end-title").focus({ preventScroll: true });
        $("picture").scrollIntoView();
    } else if (given.from !== undefined) $("scale").focus();
}

async function share() {
    const { pick, from, sharpened = 0 } = state.play;
    if (pick === undefined || from === undefined) return;
    const text = copy.shared
        .replace("{day}", String(day + 1))
        .replace("{points}", String(points({ pick, from, sharpened })))
        .replace("{sharpened}", String(sharpened))
        .replace("{off}", String(Math.abs(from - data.sign.from)));
    const url = location.origin + location.pathname;
    if (matchMedia("(pointer: coarse)").matches && "share" in navigator)
        return navigator.share({ text, url }).catch((e: Error) => {
            if (e.name !== "AbortError") throw e;
        });
    await navigator.clipboard.writeText(`${text}\n${url}`);
    notify(copy.copied);
}

$("know").onclick = () => {
    play().known = true;
    store();
    render();
    query($("names"), "button").focus();
};
$("sharpen").onclick = () => {
    const p = play();
    p.sharpened = (p.sharpened ?? 0) + 1;
    store();
    render();
    if ($("sharpen").hidden) $("know").focus();
};
$("share").onclick = () => void once("share", share);
$("names").onclick = (event) => {
    const button = (event.target as Element).closest("button");
    if (button) answer({ pick: Number(button.dataset.pick) });
};
slider.oninput = renderYears;
$("choose").onclick = () => answer({ from: Number(slider.value) });
$("like").onclick = () => void once("like", like);
$("next").onclick = () => void once("next", advance);
form.onsubmit = (event) => {
    event.preventDefault();
    void once("save", saveForm).then(() => {
        if (form.hidden) $("best").focus();
    });
};
$("stop").onclick = () => {
    change({ user: "" });
    form.reset();
    render();
    $("when").focus();
};
function adopt() {
    const other = restore<State>(PREF.times, state);
    const { pick, from } = state.play;
    if (other.day !== state.day || other.play.pick !== pick || other.play.from !== from)
        return location.reload();
    Object.assign(state.play, other.play);
    state.next = made ? [made] : other.next;
    state.unsent = other.unsent;
    render();
}

addEventListener("storage", (event) => {
    if (event.key === PREF.times && event.newValue !== null) adopt();
    else if (event.key === PREF.times) location.reload();
    if (event.key === PREF.profile) render();
});

user.value = profile().user;
reset();
for (const entry of state.unsent) void deliver(entry);
if (state.play.at) saveKnown();
render();
decode(data.sign.svg).then(render, () => notify(copy.retry, true));

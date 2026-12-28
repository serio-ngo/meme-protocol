import {
    ACTIVITY,
    ASCII,
    ASCII_MEMES,
    ASCII_MENUS,
    ASCII_VERSIONS,
    CAPTION_URL,
    CONFIG,
    GIF_MIME,
    SWIPE_CLOSE_PX,
} from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, post, query } from "./flow-browser.ts";
import { createLoader } from "./ascii-loader.ts";
import type { createClipboard } from "./flow-clipboard.ts";
import type { Asked } from "./flow-results.ts";

export type Track = (bit: keyof typeof ACTIVITY) => void;

type Tools = {
    labels: FlowCopy;
    clipboard: ReturnType<typeof createClipboard>;
    receipt: () => string;
    asked: () => Asked;
    track: Track;
    syncEdit: () => void;
};

const tidyCaption = (text: string) => {
    const [first = "", ...rest] = text.trim().split(/\s*\n\s*/);
    return [first, rest.join(" ")].filter(Boolean).join("\n").slice(0, CONFIG.CAPTION_MAX).trim();
};

let writing = 0;
let active: AbortController | undefined;
const converting = new Set<AbortController>();
const converted = new Set<string>();
export function stopExport(all = true) {
    const jobs = all ? [active, ...converting] : [active];
    if (jobs.some((job) => job && !job.signal.aborted)) hide();
    for (const job of jobs) job?.abort();
    active = undefined;
    if (!all) return;
    converting.clear();
    for (const url of converted) URL.revokeObjectURL(url);
    converted.clear();
}

const canShare = (type: string) => {
    try {
        return !!navigator.canShare?.({ files: [new File([""], "meme", { type })] });
    } catch {
        return false;
    }
};

export async function mediaBlob(o: Option, signal?: AbortSignal, read = (r: Response) => r.blob()) {
    const response = await fetch(o.url, { signal });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) throw new Error("media");
    return read(response);
}

export const own = (o: Option) => o.caption !== undefined;
const menuOf = (o: Option) =>
    ASCII_MENUS[o.url.startsWith("blob:") ? "upload" : own(o) ? "own" : "picked"];
type Pair = { o: Option; caption: HTMLElement; place: number };

async function captioned(o: Option, caption: string, ascii?: Promise<Blob>) {
    if (ascii)
        return caption
            ? Promise.all([ascii, import("./caption-png.ts")]).then(([b, m]) =>
                  m.toPng(b, caption, true),
              )
            : ascii;
    if (own(o)) throw new Error("media");
    const blob = await mediaBlob(o);
    if (o.mime !== GIF_MIME && caption)
        return import("./caption-png.ts").then((m) => m.toPng(blob, caption));
    (await createImageBitmap(blob)).close();
    return blob;
}

export const file = (blob: Blob) =>
    new File(
        [blob],
        blob.type === GIF_MIME ? "meme.gif" : blob.type === "image/png" ? "meme.png" : "meme.jpg",
        { type: blob.type },
    );

export function save(meme: File) {
    const link = document.createElement("a");
    const url = URL.createObjectURL(meme);
    link.href = url;
    link.download = meme.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
}

async function download(o: Option, labels: FlowCopy, caption: string, ascii?: Promise<Blob>) {
    try {
        save(file(await captioned(o, caption, ascii)));
        return true;
    } catch (e) {
        if ((e as Error).name !== "AbortError") notify(labels.retry, true);
        return false;
    }
}

async function share(blob: Promise<Blob>, labels: FlowCopy) {
    try {
        await navigator.share({ files: [file(await blob)] });
        return true;
    } catch (e) {
        if ((e as Error).name !== "AbortError") notify(labels.retry, true);
        return false;
    }
}

export function openViewer(cell: HTMLElement) {
    const viewer = $<HTMLDialogElement>("viewer");
    if (viewer.open) return;
    const spot = new Comment();
    cell.replaceWith(spot);
    viewer.insertBefore(cell, viewer.firstChild);
    viewer.appendChild($("snackbar"));
    let start = 0;
    viewer.ontouchstart = (e) => (start = e.touches[0]?.clientY ?? start);
    viewer.ontouchend = (e) =>
        visualViewport?.scale === 1 &&
        !(e.target as Element).closest("textarea") &&
        (e.changedTouches[0]?.clientY ?? start) - start > SWIPE_CLOSE_PX &&
        viewer.close();
    viewer.onclose = () => {
        spot.replaceWith(cell);
        $("flow").appendChild($("snackbar"));
        cell.querySelector<HTMLButtonElement>(
            cell.dataset.mark ? "[data-tool=share]" : ".tile",
        )?.focus();
    };
    viewer.showModal();
    $("viewer-close").focus();
}

const tool = (cell: HTMLElement, name: string) =>
    query<HTMLButtonElement>(cell, `[data-tool=${name}]`);

function placeMenu(menu: HTMLElement, anchor: HTMLElement) {
    const r = anchor.getBoundingClientRect();
    const gap = CONFIG.MENU_GAP_PX;
    const { clientWidth, clientHeight } = document.documentElement;
    const below = r.bottom + gap + menu.offsetHeight <= clientHeight;
    menu.style.top = `${below ? r.bottom + gap : Math.max(gap, r.top - gap - menu.offsetHeight)}px`;
    menu.style.left = `${Math.max(gap, Math.min(r.right - menu.offsetWidth, clientWidth - menu.offsetWidth - gap))}px`;
    const placedAt = scrollY;
    const moved = () => {
        if (scrollY === placedAt) return;
        removeEventListener("scroll", moved);
        if (menu.matches(":popover-open")) menu.hidePopover();
    };
    addEventListener("scroll", moved, { passive: true });
}

export const writes = () => writing > 0;

function lock(cell: HTMLElement, on: boolean, syncEdit: () => void) {
    const write = tool(cell, "caption");
    writing += on ? 1 : -1;
    write.disabled = tool(cell, "edit").disabled = on;
    write.ariaBusy = on ? "true" : null;
    syncEdit();
}

function fields(input: HTMLTextAreaElement, o: Option, labels: FlowCopy) {
    if (!o.join) return [input];
    const second = input.cloneNode() as HTMLTextAreaElement;
    input.parentNode?.insertBefore(second, input.nextSibling);
    const both = [input, second];
    both.forEach((field, i) => (field.ariaLabel = `${labels.caption} ${i + 1}`));
    return both;
}

function bindKeys(inputs: HTMLTextAreaElement[], finish: (save: boolean) => void) {
    for (const field of inputs)
        field.onkeydown = (e) => {
            if (e.key === "Escape") finish(false);
            else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                finish(true);
            }
        };
}

function bindCaption(
    cell: HTMLElement,
    o: Option,
    { labels, receipt, asked, track, syncEdit }: Tools,
    captions: () => HTMLElement[],
) {
    const caption = query(cell, ".caption");
    const input = query<HTMLTextAreaElement>(cell, ".caption-input");
    const inputs = fields(input, o, labels);
    const write = tool(cell, "caption");
    const label = query(write, ".label");
    let fromAi = false;
    write.onclick = async () => {
        hide();
        lock(cell, true, syncEdit);
        label.textContent = labels.writing;
        try {
            const { status, data } = await post(CAPTION_URL, {
                receipt: receipt(),
                asset_id: o.asset_id,
                ...asked(),
            });
            if (status !== 200 || typeof data.caption !== "string") throw data.error;
            caption.textContent = tidyCaption(data.caption);
            fromAi = !!caption.textContent;
            track("aiGenerated");
        } catch (error) {
            notify(typeof error === "string" ? error : labels.retry, true);
        } finally {
            lock(cell, false, syncEdit);
            label.textContent = labels.captionAi;
            write.focus();
        }
    };
    const finish = (save: boolean) => {
        const changed = captions().filter((text, i) => {
            const next = tidyCaption(inputs[i]?.value ?? "");
            if (!save || next === text.textContent) return false;
            text.textContent = next;
            return true;
        });
        if (changed.length) track(fromAi ? "aiEdited" : "manual");
        if (!caption.textContent) fromAi = false;
        cell.classList.remove("editing");
        tool(cell, "edit").focus();
    };
    tool(cell, "edit").onclick = () => {
        const texts = captions();
        inputs.forEach((field, i) => (field.value = texts[i]?.textContent ?? ""));
        cell.classList.add("editing");
        input.focus();
    };
    tool(cell, "done").onclick = () => finish(true);
    bindKeys(inputs, finish);
}

type Version = (typeof ASCII_VERSIONS)[number];
type AsciiVersion = Exclude<Version, "original">;
const presetOf = (version: AsciiVersion) => ASCII.versions[version];

const toGif = (
    o: Option,
    labels: FlowCopy,
    caption: string,
    sending: boolean,
    track: Track,
    { shown, blob, settled }: Versions,
) =>
    import("./gif-export.ts").then(async (m) => {
        let wait;
        do await (wait = settled());
        while (wait !== settled());
        const version = shown();
        const ascii = blob();
        stopExport(false);
        const mine = (active = new AbortController());
        return m.exportGif(
            o,
            labels,
            caption,
            mine,
            sending,
            () =>
                void download(o, labels, "", ascii).then(
                    (done) => done && track("downloadStarted"),
                ),
            version === "original" ? undefined : presetOf(version),
        );
    });

function asciiJob(
    o: Option,
    labels: FlowCopy,
    version: AsciiVersion,
    first: (b: Blob) => void,
    caption: string,
    pair: Pair | null,
) {
    const stop = new AbortController();
    converting.add(stop);
    const blob = import("./gif-export.ts").then((m) => {
        const upload = o.url.startsWith("blob:");
        const join = pair && { o: pair.o, caption: pair.caption.textContent, place: pair.place };
        const mark = !own(o)
            ? undefined
            : upload
              ? { caption, slots: ASCII_MEMES.templates.face, upload }
              : { caption, square: true, join: join ?? undefined };
        return m.asciiVersion(o, labels, presetOf(version), stop, first, mark);
    });
    const url = blob.then((b) => {
        const url = URL.createObjectURL(b);
        converted.add(url);
        return url;
    });
    return { blob, url, stop };
}

function bindSplit(
    cell: HTMLElement,
    o: Option,
    shown: () => Version,
    choose: (version: Version) => void,
) {
    const menu = query(cell, ".versions");
    const { versions, toggle } = menuOf(o);
    tool(cell, "versions").popoverTargetElement = menu;
    menu.ontoggle = (e) => e.newState === "open" && placeMenu(menu, query(cell, ".split"));
    if (own(o)) tool(cell, "ascii").popoverTargetElement = menu;
    else tool(cell, "ascii").onclick = () => choose(shown() === "original" ? toggle : "original");
    for (const button of cell.querySelectorAll<HTMLButtonElement>("[data-version]")) {
        button.hidden = !(versions as readonly string[]).includes(button.dataset.version ?? "");
        button.onclick = () => {
            menu.hidePopover();
            choose(button.dataset.version as Version);
        };
    }
}

type Versions = ReturnType<typeof makeVersions>;
const made = new WeakMap<Option, Versions>();

export function bindVersions(cell: HTMLElement, o: Option, labels: FlowCopy, changed = () => {}) {
    const versions = made.get(o) ?? makeVersions(cell, o, labels);
    made.set(o, versions);
    versions.hooks.changed = changed;
    return versions;
}

const WATCH = { childList: true, characterData: true, subtree: true };
const pairKey = (p: Pair | null) =>
    p ? `${p.o.asset_id}\n${p.caption.textContent}\n${p.place}` : "";

export const ownBlob = (o: Option) =>
    made.get(o)?.blob() ?? (own(o) ? Promise.reject(new Error("media")) : mediaBlob(o));

function picture(tile: HTMLElement, img: HTMLImageElement) {
    const loader = createLoader(tile, img);
    let early = "";
    const display = (src: string) => {
        if (early) URL.revokeObjectURL(early);
        early = "";
        img.src = src;
        if (src.startsWith("blob:")) void loader.reveal();
        else loader.stop();
    };
    const preview = (first: Blob) => {
        display(URL.createObjectURL(first));
        converted.add((early = img.src));
    };
    return { display, preview, load: loader.start };
}

function mark(cell: HTMLElement, version: Version) {
    for (const b of cell.querySelectorAll<HTMLElement>("[data-version]"))
        b.ariaPressed = String(b.dataset.version === version);
    tool(cell, "ascii").ariaPressed = String(version !== "original");
    tool(cell, "link").hidden = version !== "original";
}

function ceiling(cell: HTMLElement, split: HTMLElement, error: Error) {
    if (!(ASCII.ceilings as readonly string[]).includes(error.message)) return;
    if (split.contains(document.activeElement)) tool(cell, "share").focus();
    split.hidden = true;
}

function cache() {
    const jobs = new Map<string, ReturnType<typeof asciiJob>>();
    const tried = new Set<string>();
    let good: ReturnType<typeof asciiJob> | undefined;
    let last: ReturnType<typeof asciiJob> | undefined;
    const add = (at: string, job: ReturnType<typeof asciiJob>) => {
        for (const [key, old] of jobs)
            if (old === last && !old.stop.signal.aborted) jobs.delete(key);
        last?.stop.abort();
        jobs.set(at, (last = job));
        job.url.then(
            () => (good = job),
            () => jobs.get(at) === job && jobs.delete(at),
        );
        return job;
    };
    return {
        add,
        get: (at: string) => jobs.get(at),
        blob: (at: string) => jobs.get(at)?.blob ?? good?.blob,
        url: (otherwise: string) => good?.url ?? Promise.resolve(otherwise),
        retry: (at: string, { name }: Error) =>
            name !== "AbortError" && !tried.has(at) && !!tried.add(at),
    };
}

function pairOf({ join }: Option): Pair | null {
    if (!join) return null;
    const caption = document.createElement("p");
    caption.textContent = join.caption ?? "";
    return { o: join, caption, place: 0 };
}

const inOrder = (caption: HTMLElement, pair: Pair | null) => {
    const both = pair ? [caption, pair.caption] : [caption];
    return pair && pair.place > 1 ? both.reverse() : both;
};

function shape(o: Option, pair: Pair | null, img: HTMLImageElement) {
    if (pair) return pair.place % 2 ? 2 : 0.5;
    return own(o) ? 1 : img.naturalHeight / img.naturalWidth || 1;
}

function makeVersions(cell: HTMLElement, o: Option, labels: FlowCopy) {
    const img = query<HTMLImageElement>(cell, ".tile img");
    const caption = query(cell, ".caption");
    const hooks = { changed: () => {} };
    const jobs = cache();
    let pair = pairOf(o);
    const key = (version: Version) =>
        own(o) ? `${version}\n${caption.textContent}\n${pairKey(pair)}` : version;
    let [shown, settled]: [Version, Promise<unknown>] = ["original", Promise.resolve()];
    if (own(o)) cell.style.setProperty("--ratio", String(shape(o, pair, img)));
    const { display, preview, load } = picture(query(cell, ".tile"), img);
    const show = (version: Version) => {
        shown = version;
        mark(cell, version);
        hooks.changed();
    };
    const convert = (version: AsciiVersion) => {
        const at = key(version);
        const early = (first: Blob) => key(shown) === at && preview(first);
        void load(shape(o, pair, img));
        return jobs.add(at, asciiJob(o, labels, version, early, caption.textContent, pair));
    };
    const fail = (version: Version, error: Error, at: string) => {
        if (jobs.get(at) || (own(o) && key(shown) !== at)) return;
        if (own(o) && jobs.retry(at, error)) return choose(version, true);
        if (own(o)) return void jobs.url(o.url).then(display);
        ceiling(cell, query(cell, ".split"), error);
        if (shown !== version) return;
        show("original");
        display(o.url);
    };
    const choose = (version: Version, again = false) => {
        if (version === shown && !again) return;
        if (version === "original") return (show(version), display(o.url));
        const at = key(version);
        const job = jobs.get(at) ?? convert(version);
        show(version);
        settled = job.url.then(
            (src) => key(shown) === at && display(src),
            (error: Error) => fail(version, error, at),
        );
    };
    bindSplit(cell, o, () => shown, choose);
    if (own(o)) {
        const watch = new MutationObserver(() => choose(shown, true));
        for (const text of inOrder(caption, pair)) watch.observe(text, WATCH);
        choose(menuOf(o).toggle);
    }
    return {
        hooks,
        shown: () => shown,
        captions: () => inOrder(caption, pair),
        blob: () => (shown === "original" ? undefined : jobs.blob(key(shown))),
        settled: () => settled,
        place: (place: number) => {
            if (pair) pair = { ...pair, place };
            choose(shown, true);
        },
    };
}

const names = (o: Option, place = 0) => {
    const both = o.join ? [o.alt, o.join.alt] : [o.alt];
    return (place > 1 ? both.reverse() : both).join(" | ");
};

export function bindJoin(cell: HTMLElement, o: Option) {
    const versions = made.get(o);
    if (!versions || !o.join) return;
    const img = query<HTMLImageElement>(cell, ".tile img");
    let place = 0;
    for (const [name, bit] of [
        ["move", 2],
        ["turn", 1],
    ] as const) {
        const button = tool(cell, name);
        button.hidden = false;
        button.onclick = () => {
            place ^= bit;
            cell.classList.toggle("stacked", place % 2 === 1);
            img.alt = names(o, place);
            versions.place(place);
        };
    }
    cell.classList.add("pair");
}

export function bindTools(cell: HTMLElement, o: Option, tools: Tools) {
    query(cell, ".tools").inert = false;
    const [{ labels, clipboard, track }, caption] = [tools, query(cell, ".caption")];
    const menu = query(cell, ".tools > .menu");
    const text = () => (own(o) ? "" : caption.textContent);
    let prepared: { key: string; blob: Promise<Blob> } | undefined;
    const exported = (bit: "copyImage" | "downloadStarted" | "nativeShareCompleted") => {
        const rendered = version.captions().some((c) => c.textContent);
        return (done: boolean) => {
            if (!done) return;
            track(bit);
            if (rendered) track("exportedWithCaption");
        };
    };
    const trigger = tool(cell, "share");
    const send = tool(cell, "send");
    const gif = o.mime === GIF_MIME;
    trigger.popoverTargetElement = menu;
    tool(cell, "copy").hidden = gif;
    send.hidden = !canShare(gif ? GIF_MIME : "image/png");
    tool(cell, "caption").hidden = !tools.receipt() || own(o);
    const prepare = () => {
        placeMenu(menu, trigger);
        if (send.hidden || (gif && text())) return;
        prepared = { key: key(), blob: render() };
        prepared.blob.catch(() => {});
    };
    const version = bindVersions(cell, o, labels, () => menu.matches(":popover-open") && prepare());
    const key = () => `${version.shown()}\n${caption.textContent}`;
    const render = () => captioned(o, text(), version.blob());
    const animate = (sending: boolean, bit: "downloadStarted" | "nativeShareCompleted") =>
        toGif(o, labels, text(), sending, track, version).then(exported(bit));
    menu.ontoggle = (e) => e.newState === "open" && prepare();
    const act = (run: () => unknown) => () => {
        menu.hidePopover();
        void run();
    };
    tool(cell, "copy").onclick = act(() =>
        clipboard.copy(o, text(), undefined, version.blob()).then(exported("copyImage")),
    );
    tool(cell, "download").onclick = () =>
        void (gif && text()
            ? animate(false, "downloadStarted")
            : download(o, labels, text(), version.blob()).then(exported("downloadStarted")));
    tool(cell, "link").onclick = act(() =>
        clipboard.link(o).then((done) => done && track("copyLink")),
    );
    send.onclick = act(() =>
        gif && text()
            ? animate(true, "nativeShareCompleted")
            : share(prepared?.key === key() ? prepared.blob : render(), labels).then(
                  exported("nativeShareCompleted"),
              ),
    );
    tool(cell, "full").onclick = act(() => openViewer(cell));
    bindCaption(cell, o, tools, version.captions);
}

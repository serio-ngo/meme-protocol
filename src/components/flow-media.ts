import {
    ACTIVITY,
    ASCII,
    ASCII_VERSIONS,
    CAPTION_URL,
    CONFIG,
    GIF_MIME,
    SWIPE_CLOSE_PX,
} from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, post, query } from "./flow-browser.ts";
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
export function stopExport() {
    if (active && !active.signal.aborted) {
        active.abort();
        hide();
    }
    active = undefined;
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
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/"))
        throw new Error("media");
    return read(response);
}

async function captioned(o: Option, caption: string, ascii?: Promise<Blob>) {
    if (ascii)
        return caption
            ? Promise.all([ascii, import("./caption-png.ts")]).then(([b, m]) => m.toPng(b, caption))
            : ascii;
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
    addEventListener("scroll", () => menu.matches(":popover-open") && menu.hidePopover(), {
        once: true,
        passive: true,
    });
}

export const writes = () => writing > 0;

function lock(cell: HTMLElement, on: boolean, syncEdit: () => void) {
    const write = tool(cell, "caption");
    writing += on ? 1 : -1;
    write.disabled = tool(cell, "edit").disabled = on;
    write.ariaBusy = on ? "true" : null;
    syncEdit();
}

function bindCaption(
    cell: HTMLElement,
    o: Option,
    { labels, receipt, asked, track, syncEdit }: Tools,
) {
    const caption = query(cell, ".caption");
    const input = query<HTMLTextAreaElement>(cell, ".caption-input");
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
        const next = tidyCaption(input.value);
        if (save && next !== caption.textContent) {
            caption.textContent = next;
            track(fromAi ? "aiEdited" : "manual");
            if (!next) fromAi = false;
        }
        cell.classList.remove("editing");
        tool(cell, "edit").focus();
    };
    tool(cell, "edit").onclick = () => {
        input.value = caption.textContent;
        cell.classList.add("editing");
        input.focus();
    };
    tool(cell, "done").onclick = () => finish(true);
    input.onkeydown = (e) => {
        if (e.key === "Escape") finish(false);
        else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            finish(true);
        }
    };
}

type Version = (typeof ASCII_VERSIONS)[number];

const toGif = (
    o: Option,
    labels: FlowCopy,
    caption: string,
    sending: boolean,
    track: Track,
    { shown, blob }: Versions,
) =>
    import("./gif-export.ts").then(async (m) => {
        const version = shown();
        const ascii = blob();
        await ascii?.catch(() => {});
        stopExport();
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
            version === "original" ? undefined : ASCII.versions[version],
        );
    });

type Versions = ReturnType<typeof bindVersions>;

function bindVersions(cell: HTMLElement, o: Option, labels: FlowCopy, changed: () => void) {
    const img = query<HTMLImageElement>(cell, ".tile img");
    const buttons = [...cell.querySelectorAll<HTMLButtonElement>("[data-version]")];
    const views = new Map<Version, Promise<string>>();
    const blobs = new Map<Version, Promise<Blob>>();
    let shown: Version = "original";
    const row = query(cell, ".versions");
    const gif = o.mime === GIF_MIME;
    row.hidden = gif ? !("ImageDecoder" in self && "Worker" in self) : !("Worker" in self);
    let early = "";
    const display = (src: string) => {
        if (early) URL.revokeObjectURL(early);
        early = "";
        img.src = src;
    };
    const show = (version: Version) => {
        shown = version;
        for (const b of buttons) b.ariaPressed = String(b.dataset.version === version);
        tool(cell, "link").hidden = version !== "original";
        changed();
    };
    const convert = (version: Exclude<Version, "original">) => {
        const blob = import("./gif-export.ts").then((m) => {
            if (gif) stopExport();
            const mine = gif ? (active = new AbortController()) : new AbortController();
            return m.asciiVersion(o, labels, ASCII.versions[version], mine, (first) => {
                if (shown !== version) return;
                display(URL.createObjectURL(first));
                early = img.src;
            });
        });
        blobs.set(version, blob);
        const url = blob.then((b) => URL.createObjectURL(b));
        url.catch(() => (views.delete(version), blobs.delete(version)));
        views.set(version, url);
        return url;
    };
    for (const button of buttons)
        button.onclick = () => {
            const version = button.dataset.version as Version;
            if (version === shown) return;
            if (version === "original") return (show(version), display(o.url));
            const view = views.get(version) ?? convert(version);
            show(version);
            view.then(
                (url) => shown === version && display(url),
                (error: Error) => {
                    if ((ASCII.ceilings as readonly string[]).includes(error.message))
                        row.hidden = true;
                    if (shown !== version) return;
                    show("original");
                    display(o.url);
                },
            );
        };
    return {
        shown: () => shown,
        blob: () => (shown === "original" ? undefined : blobs.get(shown)),
    };
}

export function bindTools(cell: HTMLElement, o: Option, tools: Tools) {
    query(cell, ".tools").inert = false;
    const { labels, clipboard, track } = tools;
    const caption = query(cell, ".caption");
    const menu = query(cell, ".menu");
    const text = () => caption.textContent;
    let prepared: { key: string; blob: Promise<Blob> } | undefined;
    const exported = (bit: "copyImage" | "downloadStarted" | "nativeShareCompleted") => {
        const rendered = text();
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
    query(cell, "[data-preview-only]").hidden =
        !gif || ("ImageDecoder" in self && "Worker" in self);
    send.hidden = !canShare(gif ? GIF_MIME : "image/png");
    const prepare = () => {
        placeMenu(menu, trigger);
        if (send.hidden || (gif && text())) return;
        prepared = { key: key(), blob: render() };
        prepared.blob.catch(() => {});
    };
    const version = bindVersions(cell, o, labels, () => menu.matches(":popover-open") && prepare());
    const key = () => `${version.shown()}\n${text()}`;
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
    tool(cell, "download").onclick = act(() =>
        gif && text()
            ? animate(false, "downloadStarted")
            : download(o, labels, text(), version.blob()).then(exported("downloadStarted")),
    );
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
    bindCaption(cell, o, tools);
}

import {
    ACTIVITY,
    CAPTION_STYLE,
    CAPTION_URL,
    CONFIG,
    GIF_MIME,
    SWIPE_CLOSE_PX,
} from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, hide, notify, post, query } from "./flow-browser.ts";
import type { createClipboard } from "./flow-clipboard.ts";
import type { Asked, Direction } from "./flow-results.ts";

export type Track = (bit: keyof typeof ACTIVITY) => void;

type Tools = {
    labels: FlowCopy;
    clipboard: ReturnType<typeof createClipboard>;
    receipt: () => string;
    asked: () => Asked;
    track: Track;
};

const tidyCaption = (text: string) => {
    const [first = "", ...rest] = text.trim().split(/\s*\n\s*/);
    return [first, rest.join(" ")].filter(Boolean).join("\n").slice(0, CONFIG.CAPTION_MAX).trim();
};

let writing = 0;

const canShare = () => {
    try {
        return !!navigator.canShare?.({
            files: [new File([""], "meme.png", { type: "image/png" })],
        });
    } catch {
        return false;
    }
};

function drawCaption(context: CanvasRenderingContext2D, caption: string, w: number, h: number) {
    const text = caption.toLocaleUpperCase(document.documentElement.lang);
    const draw = CONFIG.CAPTION_DRAW;
    const max = w * draw.width;
    let size = Math.min(w * draw.size, h / (2 * draw.line + 1));
    let lines: string[] = [];
    for (; size > draw.minPx; size *= draw.shrink) {
        context.font = `900 ${size}px ${CAPTION_STYLE.font}`;
        lines = text.split("\n").flatMap((part) =>
            part.split(/\s+/).reduce<string[]>((out, word) => {
                const line = out.length ? `${out.at(-1)} ${word}` : word;
                if (out.length && context.measureText(line).width > max) out.push(word);
                else out[Math.max(0, out.length - 1)] = line;
                return out;
            }, []),
        );
        if (lines.length <= 2 && lines.every((l) => context.measureText(l).width <= max)) break;
    }
    context.textAlign = "center";
    context.textBaseline = "bottom";
    context.lineJoin = "round";
    context.lineWidth = size * draw.stroke;
    context.strokeStyle = CAPTION_STYLE.stroke;
    context.fillStyle = CAPTION_STYLE.fill;
    lines.forEach((line, i) => {
        const y = h * draw.base - (lines.length - 1 - i) * size * draw.line;
        context.strokeText(line, w / 2, y);
        context.fillText(line, w / 2, y);
    });
}

export const toPng = async (blob: Blob, caption = ""): Promise<Blob> => {
    const bmp = await createImageBitmap(blob);
    if (blob.type === "image/png" && !caption) {
        bmp.close();
        return blob;
    }
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    try {
        if (!context) throw new Error("canvas");
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        context.drawImage(bmp, 0, 0);
    } finally {
        bmp.close();
    }
    if (caption) drawCaption(context, caption, canvas.width, canvas.height);
    return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png")))));
};

export async function mediaBlob(o: Option) {
    const response = await fetch(o.url);
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/"))
        throw new Error("media");
    return response.blob();
}

async function captioned(o: Option, caption: string) {
    const blob = await mediaBlob(o);
    if (o.mime !== GIF_MIME && caption) return toPng(blob, caption);
    (await createImageBitmap(blob)).close();
    return blob;
}

const file = (blob: Blob) =>
    new File(
        [blob],
        blob.type === GIF_MIME ? "meme.gif" : blob.type === "image/png" ? "meme.png" : "meme.jpg",
        { type: blob.type },
    );

async function download(o: Option, labels: FlowCopy, caption: string) {
    try {
        const meme = file(await captioned(o, caption));
        const link = document.createElement("a");
        const url = URL.createObjectURL(meme);
        link.href = url;
        link.download = meme.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
        return true;
    } catch {
        notify(labels.downloadFailed, true);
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

function lock(cell: HTMLElement, on: boolean) {
    const write = tool(cell, "caption");
    writing += on ? 1 : -1;
    write.disabled = tool(cell, "edit").disabled = on;
    write.ariaBusy = on ? "true" : null;
    $<HTMLButtonElement>("edit").disabled = writing > 0;
    $("reroll").inert = writing > 0;
}

function bindCaption(cell: HTMLElement, o: Option, { labels, receipt, asked, track }: Tools) {
    const caption = query(cell, ".caption");
    const input = query<HTMLTextAreaElement>(cell, ".caption-input");
    const write = tool(cell, "caption");
    const label = query(write, ".label");
    let fromAi = false;
    write.onclick = async () => {
        hide();
        lock(cell, true);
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
            notify(typeof error === "string" ? error : labels.captionFailed, true);
        } finally {
            lock(cell, false);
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

export function bindTools(cell: HTMLElement, o: Option, tools: Tools) {
    query(cell, ".tools").inert = false;
    const { labels, clipboard, track } = tools;
    const caption = query(cell, ".caption");
    const menu = query(cell, ".menu");
    const text = () => caption.textContent;
    let prepared: { text: string; blob: Promise<Blob> } | undefined;
    const exported = (bit: "copyImage" | "downloadStarted" | "nativeShareCompleted") => {
        const rendered = o.mime !== GIF_MIME && text();
        return (done: boolean) => {
            if (!done) return;
            track(bit);
            if (rendered) track("exportedWithCaption");
        };
    };
    const trigger = tool(cell, "share");
    const send = tool(cell, "send");
    trigger.popoverTargetElement = menu;
    tool(cell, "copy").hidden = o.mime === GIF_MIME;
    query(cell, "[data-preview-only]").hidden = o.mime !== GIF_MIME;
    send.hidden = !canShare();
    menu.addEventListener("toggle", (e) => {
        if ((e as ToggleEvent).newState !== "open") return;
        placeMenu(menu, trigger);
        if (send.hidden) return;
        const current = text();
        prepared = { text: current, blob: captioned(o, current) };
        prepared.blob.catch(() => {});
    });
    const act = (run: () => unknown) => () => {
        menu.hidePopover();
        void run();
    };
    tool(cell, "copy").onclick = act(() => clipboard.copy(o, text()).then(exported("copyImage")));
    tool(cell, "download").onclick = act(() =>
        download(o, labels, text()).then(exported("downloadStarted")),
    );
    tool(cell, "link").onclick = act(() =>
        clipboard.link(o).then((done) => done && track("copyLink")),
    );
    send.onclick = act(() =>
        share(prepared?.text === text() ? prepared.blob : captioned(o, text()), labels).then(
            exported("nativeShareCompleted"),
        ),
    );
    tool(cell, "full").onclick = act(() => openViewer(cell));
    bindCaption(cell, o, tools);
}

export function bindReroll(strip: HTMLElement, go: (direction: Direction) => void) {
    const handle = query(strip, ".handle");
    for (const face of strip.querySelectorAll<HTMLButtonElement>("[data-reroll]"))
        face.onclick = () => go(face.dataset.reroll as Direction);
    let drag: { start: number; max: number; dx: number } | null = null;
    const slide = (dx: number) => handle.style.setProperty("--dx", `${dx}px`);
    handle.onpointerdown = (e) => {
        if (e.button !== 0) return;
        handle.setPointerCapture(e.pointerId);
        const room = strip.getBoundingClientRect().width - handle.getBoundingClientRect().width;
        drag = { start: e.clientX, max: room / 2 - CONFIG.REROLL_DRAG.edgePx, dx: 0 };
    };
    handle.onpointermove = (e) => {
        if (!drag) return;
        drag.dx = Math.max(-drag.max, Math.min(drag.max, e.clientX - drag.start));
        slide(drag.dx);
    };
    handle.onpointerup = handle.onpointercancel = (e) => {
        if (!drag) return;
        const { dx, max } = drag;
        drag = null;
        slide(0);
        if (e.type === "pointerup" && Math.abs(dx) >= max * CONFIG.REROLL_DRAG.trigger)
            go(dx < 0 ? "sadder" : "happier");
    };
}

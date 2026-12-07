import { BRAND, CAPTION_URL, CONFIG, GIF_MIME, type Emotion } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, notify, post, setSource } from "./flow-browser.ts";
import type { createClipboard } from "./flow-clipboard.ts";
import type { RoundBody } from "./flow-pad.ts";
import type { Asked, Direction } from "./flow-results.ts";

type Tools = {
    labels: FlowCopy;
    copy: ReturnType<typeof createClipboard>;
    receipt: () => string;
    asked: () => Asked;
};

export const tidyCaption = (text: string) => {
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
    let size = w * draw.size;
    let lines: string[] = [];
    for (; size > draw.minPx; size *= draw.shrink) {
        context.font = `900 ${size}px ${BRAND.fonts.caption}`;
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
    context.lineJoin = "round";
    context.lineWidth = size * draw.stroke;
    context.strokeStyle = BRAND.night;
    context.fillStyle = BRAND.onAccent;
    lines.forEach((line, i) => {
        const y = h * draw.base - (lines.length - 1 - i) * size * draw.line;
        context.strokeText(line, w / 2, y);
        context.fillText(line, w / 2, y);
    });
}

export const toPng = async (blob: Blob, caption = ""): Promise<Blob> => {
    if (blob.type === "image/png" && !caption) return blob;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    const bmp = await createImageBitmap(blob);
    try {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        context.drawImage(bmp, 0, 0);
    } finally {
        bmp.close();
    }
    if (caption) drawCaption(context, caption, canvas.width, canvas.height);
    return new Promise((ok, fail) =>
        canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png"))), "image/png"),
    );
};

export async function mediaBlob(o: Option) {
    const response = await fetch(o.url, { mode: "cors" });
    if (!response.ok) throw new Error(String(response.status));
    return response.blob();
}

export async function captioned(o: Option, caption: string) {
    const blob = await mediaBlob(o);
    if (o.mime !== GIF_MIME) return caption ? toPng(blob, caption) : blob;
    if (blob.type !== GIF_MIME) throw new Error("mime");
    return blob;
}

const file = (blob: Blob) =>
    new File(
        [blob],
        blob.type === GIF_MIME ? "meme.gif" : blob.type === "image/png" ? "meme.png" : "meme.jpg",
        { type: blob.type },
    );

export async function download(o: Option, labels: FlowCopy, caption: string) {
    try {
        const meme = file(await captioned(o, caption));
        const link = document.createElement("a");
        const url = URL.createObjectURL(meme);
        link.href = url;
        link.download = meme.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
    } catch {
        notify(labels.downloadFailed, true);
    }
}

export async function share(blob: Promise<Blob>, labels: FlowCopy) {
    try {
        await navigator.share({ files: [file(await blob)] });
    } catch (e) {
        if ((e as Error).name !== "AbortError") notify(labels.retry, true);
    }
}

export function openViewer(
    o: Option,
    cell: HTMLElement,
    labels: FlowCopy,
    copy: ReturnType<typeof createClipboard>,
) {
    const caption = cell.querySelector(".caption")!.textContent;
    const trigger = cell.querySelector<HTMLButtonElement>("[data-tool=share]");
    const image = $<HTMLImageElement>("viewer-image");
    image.src = o.url;
    image.alt = o.alt;
    $("viewer-chip").replaceChildren(
        ...[...cell.querySelectorAll<HTMLElement>(".chip")]
            .filter((chip) => chip.dataset.mark === cell.dataset.mark)
            .map((chip) => chip.cloneNode(true)),
    );
    $("viewer-copy").onclick = () => copy(o, caption);
    $("viewer-download").onclick = () => download(o, labels, caption);
    setSource($<HTMLAnchorElement>("viewer-source"), o.url, labels.source);
    const viewer = $<HTMLDialogElement>("viewer");
    viewer.appendChild($("snackbar"));
    viewer.onclose = () => {
        if (viewer.open) return;
        $("flow").appendChild($("snackbar"));
        (cell.dataset.mark ? trigger : cell.querySelector<HTMLButtonElement>(".tile"))?.focus();
    };
    viewer.showModal();
}

export function bindTools(cell: HTMLElement, o: Option, { labels, copy, receipt, asked }: Tools) {
    const tool = (name: string) => cell.querySelector<HTMLButtonElement>(`[data-tool=${name}]`)!;
    const caption = cell.querySelector<HTMLElement>(".caption")!;
    const input = cell.querySelector<HTMLTextAreaElement>(".caption-input")!;
    const menu = cell.querySelector<HTMLElement>(".menu")!;
    const write = tool("caption");
    const label = write.querySelector(".label")!;
    const text = () => caption.textContent;
    let prepared: Promise<Blob> | null = null;
    tool("share").popoverTargetElement = menu;
    tool("send").hidden = !canShare();
    menu.addEventListener("toggle", (e) => {
        if ((e as ToggleEvent).newState !== "open") return;
        const r = tool("share").getBoundingClientRect();
        const gap = CONFIG.MENU_GAP_PX;
        const { clientWidth, clientHeight } = document.documentElement;
        const below = r.bottom + gap + menu.offsetHeight <= clientHeight;
        menu.style.top = `${below ? r.bottom + gap : Math.max(gap, r.top - gap - menu.offsetHeight)}px`;
        menu.style.left = `${Math.max(gap, Math.min(r.right - menu.offsetWidth, clientWidth - menu.offsetWidth - gap))}px`;
        addEventListener("scroll", () => menu.matches(":popover-open") && menu.hidePopover(), {
            once: true,
            passive: true,
        });
        if (tool("send").hidden) return;
        prepared = captioned(o, text());
        prepared.catch(() => {});
    });
    const act = (run: () => unknown) => () => {
        menu.hidePopover();
        void run();
    };
    tool("copy").onclick = act(() => copy(o, text()));
    tool("download").onclick = act(() => download(o, labels, text()));
    tool("link").onclick = act(() =>
        navigator.clipboard.writeText(o.url).then(
            () => notify(labels.copied),
            () => notify(labels.copyFailed, true),
        ),
    );
    tool("send").onclick = act(() => share(prepared ?? captioned(o, text()), labels));
    tool("full").onclick = act(() => openViewer(o, cell, labels, copy));
    const lock = (on: boolean) => {
        writing += on ? 1 : -1;
        write.disabled = tool("edit").disabled = on;
        write.ariaBusy = on ? "true" : null;
        $<HTMLButtonElement>("edit").disabled = writing > 0;
        $("reroll").inert = writing > 0;
    };
    write.onclick = async () => {
        lock(true);
        label.textContent = labels.writing;
        try {
            const { status, data } = await post(CAPTION_URL, {
                receipt: receipt(),
                asset_id: o.asset_id,
                ...asked(),
            });
            if (status !== 200 || typeof data.caption !== "string") throw data.error;
            caption.textContent = tidyCaption(data.caption);
        } catch (error) {
            notify(typeof error === "string" ? error : labels.captionFailed, true);
        } finally {
            lock(false);
            label.textContent = labels.captionAi;
            write.focus();
        }
    };
    const finish = (save: boolean) => {
        if (save) caption.textContent = tidyCaption(input.value);
        cell.classList.remove("editing");
        tool("edit").focus();
    };
    tool("edit").onclick = () => {
        input.value = text();
        cell.classList.add("editing");
        input.focus();
    };
    tool("done").onclick = () => finish(true);
    input.onkeydown = (e) => {
        if (e.key === "Escape") finish(false);
        else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            finish(true);
        }
    };
}

export const raise = (emotion: Emotion | null, lift: readonly (keyof Emotion)[]): Emotion => {
    const base = emotion ?? { joy: 0, sadness: 0, surprise: 0, calm: 0 };
    const up = (key: keyof Emotion) =>
        lift.includes(key)
            ? Math.min(CONFIG.EMOTION_MAX, base[key] + CONFIG.REROLL_STEP)
            : base[key];
    return { joy: up("joy"), sadness: up("sadness"), surprise: up("surprise"), calm: up("calm") };
};

export const rerollBody = (body: RoundBody, direction: Direction, shown: string[]): RoundBody => ({
    ...body,
    emotion: raise(body.emotion, CONFIG.REROLL[direction]),
    exclude: shown,
});

export function bindReroll(strip: HTMLElement, go: (direction: Direction) => void) {
    const handle = strip.querySelector<HTMLElement>(".handle")!;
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

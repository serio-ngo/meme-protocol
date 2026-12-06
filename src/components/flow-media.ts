import { CONFIG, GIF_MIME } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, notify, setSource } from "./flow-browser.ts";
import type { createClipboard } from "./flow-clipboard.ts";

export const toPng = async (blob: Blob): Promise<Blob> => {
    if (blob.type === "image/png") return blob;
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
    return new Promise((ok, fail) =>
        canvas.toBlob((b) => (b ? ok(b) : fail(new Error("png"))), "image/png"),
    );
};

export async function mediaBlob(o: Option) {
    const response = await fetch(o.url, { mode: "cors" });
    if (!response.ok) throw new Error(String(response.status));
    return response.blob();
}

export async function download(o: Option, labels: FlowCopy) {
    try {
        const blob = await mediaBlob(o);
        const gif = o.mime === GIF_MIME;
        if (gif && blob.type !== GIF_MIME) throw new Error("mime");
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = gif ? "meme.gif" : blob.type === "image/png" ? "meme.png" : "meme.jpg";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
    } catch {
        notify(labels.downloadFailed, true);
    }
}

export function openViewer(
    o: Option,
    cell: HTMLElement,
    labels: FlowCopy,
    copy: ReturnType<typeof createClipboard>,
) {
    const trigger = cell.querySelector<HTMLButtonElement>("[data-tool=full]");
    const image = $<HTMLImageElement>("viewer-image");
    image.src = o.url;
    image.alt = o.alt;
    $("viewer-chip").replaceChildren(
        ...[...cell.querySelectorAll<HTMLElement>(".chip")]
            .filter((chip) => chip.dataset.mark === cell.dataset.mark)
            .map((chip) => chip.cloneNode(true)),
    );
    $("viewer-copy").onclick = () => copy(o);
    $("viewer-download").onclick = () => download(o, labels);
    setSource($<HTMLAnchorElement>("viewer-source"), o.url, labels.source);
    const viewer = $<HTMLDialogElement>("viewer");
    viewer.appendChild($("snackbar"));
    viewer.onclose = () => {
        if (viewer.open) return;
        $("flow").appendChild($("snackbar"));
        trigger?.focus();
    };
    viewer.showModal();
}

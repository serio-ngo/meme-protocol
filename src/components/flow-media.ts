import { CONFIG } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $ } from "./flow-browser.ts";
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

function setDownload(link: HTMLAnchorElement, png: Blob) {
    link.href = URL.createObjectURL(png);
    link.download = "meme.png";
    return link.href;
}

function revokeLater(url: string) {
    setTimeout(() => URL.revokeObjectURL(url), CONFIG.DOWNLOAD_REVOKE_MS);
}

function releaseDownload(link: HTMLAnchorElement) {
    if (!link.download) return;
    revokeLater(link.href);
    link.removeAttribute("download");
}

export function save(png: Blob) {
    const link = document.createElement("a");
    const url = setDownload(link, png);
    link.click();
    revokeLater(url);
}

let opening = 0;

export function openViewer(
    o: Option,
    cell: HTMLElement,
    labels: FlowCopy,
    clipboard: ReturnType<typeof createClipboard>,
) {
    const current = ++opening;
    const image = $<HTMLImageElement>("viewer-image");
    image.src = o.url;
    image.alt = o.alt;
    $("viewer-chip").replaceChildren(
        ...[...cell.querySelectorAll<HTMLElement>(".chip")]
            .filter((chip) => chip.dataset.mark === cell.dataset.mark)
            .map((chip) => chip.cloneNode(true)),
    );
    $("viewer-copy").onclick = () => clipboard.copy(o);
    const action = $<HTMLAnchorElement>("viewer-download");
    const actionLabel = action.querySelector("span")!;
    releaseDownload(action);
    action.href = o.url;
    action.target = "_blank";
    actionLabel.textContent = labels.openImage;
    const source = $<HTMLAnchorElement>("viewer-source");
    source.href = o.url;
    source.textContent = new URL(o.url).hostname;
    source.setAttribute("aria-label", `${labels.source}: ${source.textContent}`);
    $("viewer-giphy").hidden = new URL(o.url).origin !== CONFIG.GIPHY.origin;
    const viewer = $<HTMLDialogElement>("viewer");
    viewer.appendChild($("snackbar"));
    viewer.onclose = () => {
        if (viewer.open) return;
        releaseDownload(action);
        $("flow").appendChild($("snackbar"));
    };
    viewer.showModal();
    void clipboard.pngFor(o).then(
        (png) => {
            if (!viewer.open || current !== opening) return;
            setDownload(action, png);
            action.removeAttribute("target");
            actionLabel.textContent = labels.download;
        },
        () => {},
    );
}

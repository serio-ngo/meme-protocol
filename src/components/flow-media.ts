import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $ } from "./flow-browser.ts";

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

export function openViewer(
    o: Option,
    cell: HTMLElement,
    labels: FlowCopy,
    clipboard: { copy: (o: Option) => unknown; download: (o: Option) => unknown },
) {
    const image = $<HTMLImageElement>("viewer-image");
    image.src = o.url;
    image.alt = o.alt;
    $("viewer-chip").replaceChildren(
        ...[...cell.querySelectorAll<HTMLElement>(".chip")]
            .filter((chip) => chip.dataset.mark === cell.dataset.mark)
            .map((chip) => chip.cloneNode(true)),
    );
    $("viewer-copy").onclick = () => clipboard.copy(o);
    $("viewer-download").onclick = () => clipboard.download(o);
    const source = $<HTMLAnchorElement>("viewer-source");
    source.href = o.source_url;
    source.textContent = new URL(o.source_url).hostname;
    source.setAttribute("aria-label", `${labels.source}: ${source.textContent}`);
    $<HTMLDialogElement>("viewer").showModal();
}

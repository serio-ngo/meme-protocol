import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $ } from "./flow-browser.ts";

const toPng = async (blob: Blob): Promise<Blob> => {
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

export function createClipboard(labels: FlowCopy) {
    const pngs = new Map<string, Promise<Blob>>();
    let copyAttempt = 0;
    let selected: Option | null = null;

    function imageForCopy(option: Option) {
        const existing = pngs.get(option.url);
        if (existing) return existing;
        const image = fetch(option.url, { mode: "cors" })
            .then((res) => {
                if (!res.ok) throw new Error(String(res.status));
                return res.blob();
            })
            .then(toPng);
        pngs.set(option.url, image);
        image.catch(() => {
            if (pngs.get(option.url) === image) pngs.delete(option.url);
        });
        return image;
    }

    function select(option: Option | null) {
        copyAttempt++;
        $("copy-status").textContent = "";
        $("copy-again").hidden = true;
        $("copy-actions").hidden = !option;
        const dl = $<HTMLAnchorElement>("download");
        if (dl.href.startsWith("blob:")) URL.revokeObjectURL(dl.href);
        dl.removeAttribute("href");
        selected = option;
        if (!option) return;
        imageForCopy(option)
            .then((png) => {
                if (selected === option) dl.href = URL.createObjectURL(png);
            })
            .catch(() => {
                if (selected === option) dl.href = option.url;
            });
    }

    async function copyImage(o: Option) {
        const attempt = ++copyAttempt;
        try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": imageForCopy(o) })]);
            if (attempt !== copyAttempt) return;
            $("copy-status").textContent = labels.copied;
            const retry = $("copy-again");
            if (document.activeElement === retry) $("download").focus();
            retry.hidden = true;
        } catch {
            if (attempt !== copyAttempt) return;
            $("copy-status").textContent = labels.copyFailed;
            $("copy-again").hidden = false;
        }
    }

    return {
        select,
        copyImage,
    };
}

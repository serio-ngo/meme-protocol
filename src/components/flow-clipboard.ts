import { CONFIG } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { notify } from "./flow-browser.ts";

export function createClipboard(labels: FlowCopy) {
    const pngs = new Map<string, Promise<Blob>>();
    let attempt = 0;

    function imageForCopy(option: Option) {
        const existing = pngs.get(option.url);
        if (existing) return existing;
        const image = fetch(option.url, { mode: "cors" })
            .then((res) => {
                if (!res.ok) throw new Error(String(res.status));
                return res.blob();
            })
            .then(async (blob) => (await import("./flow-media.ts")).toPng(blob));
        pngs.set(option.url, image);
        image.catch(() => {
            if (pngs.get(option.url) === image) pngs.delete(option.url);
        });
        return image;
    }

    async function download(option: Option) {
        const link = document.createElement("a");
        const png = await imageForCopy(option).catch(() => null);
        link.download = "meme.png";
        if (png) link.href = URL.createObjectURL(png);
        else Object.assign(link, { href: option.url, target: "_blank", rel: "noopener" });
        link.click();
        if (png) setTimeout(() => URL.revokeObjectURL(link.href), CONFIG.DOWNLOAD_REVOKE_MS);
    }

    async function copy(option: Option) {
        const current = ++attempt;
        try {
            await navigator.clipboard.write([
                new ClipboardItem({ "image/png": imageForCopy(option) }),
            ]);
            if (current !== attempt) return;
            notify(labels.copied, false, { label: labels.download, run: () => download(option) });
        } catch {
            if (current !== attempt) return;
            notify(labels.copyFailed, true, { label: labels.retry, run: () => copy(option) });
        }
    }

    return { copy, download };
}

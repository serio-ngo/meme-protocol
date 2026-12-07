import { GIF_MIME } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { hide, notify } from "./flow-browser.ts";

export function createClipboard(labels: FlowCopy) {
    let attempt = 0;
    return async (option: Option, caption = "", relevant = () => true) => {
        const current = ++attempt;
        const gif = option.mime === GIF_MIME;
        hide();
        try {
            if (gif) await navigator.clipboard.writeText(option.url);
            else {
                const png = import("./flow-media.ts").then((m) =>
                    m.mediaBlob(option).then((blob) => m.toPng(blob, caption)),
                );
                void png.catch(() => {});
                await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
            }
            if (current === attempt && relevant()) notify(labels.copied);
        } catch {
            if (current === attempt && relevant())
                notify(labels.copyFailed, true, {
                    label: labels.open,
                    run: () => {
                        window.open(option.url, "_blank", "noopener");
                    },
                });
        }
    };
}

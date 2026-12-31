import { GIF_MIME } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { hide, notify } from "./flow-browser.ts";

export function createClipboard(labels: FlowCopy) {
    let attempt = 0;
    const run = async (write: () => Promise<void>, url: string, relevant = () => true) => {
        const current = ++attempt;
        hide();
        try {
            await write();
            if (current === attempt && relevant()) notify(labels.copied);
            return true;
        } catch {
            if (current === attempt && relevant())
                notify(labels.copyFailed, true, {
                    label: labels.open,
                    run: () => void window.open(url, "_blank", "noopener"),
                });
            return false;
        }
    };
    const link = (option: Option, relevant?: () => boolean) =>
        run(() => navigator.clipboard.writeText(option.url), option.url, relevant);
    const copy = (
        option: Option,
        caption = option.ascii ? "" : option.caption,
        relevant?: () => boolean,
        source?: Promise<Blob>,
    ) =>
        option.mime === GIF_MIME
            ? link(option, relevant)
            : run(
                  () => {
                      const png = Promise.all([
                          import("./flow-media.ts"),
                          import("./caption-png.ts"),
                      ]).then(([m, c]) =>
                          (source ?? m.ownBlob(option)).then((blob) =>
                              c.toPng(blob, caption, !!source),
                          ),
                      );
                      void png.catch(() => {});
                      return navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
                  },
                  option.url,
                  relevant,
              );
    return { copy, link };
}

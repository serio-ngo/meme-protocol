import { GIF_MIME } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { hide, notify } from "./flow-browser.ts";
import { file, mediaBlob, save } from "./flow-media.ts";

const supported = "ImageDecoder" in self && "Worker" in self;

const encodeGif = (
    blob: Blob,
    caption: string,
    progress: (done: number, total: number) => void,
    signal: AbortSignal,
) =>
    new Promise<Blob>((ok, fail) => {
        const worker = new Worker(new URL("./gif-worker.ts", import.meta.url), { type: "module" });
        const end = (settle: () => void) => {
            worker.terminate();
            settle();
        };
        signal.addEventListener("abort", () => end(() => fail(signal.reason)), { once: true });
        worker.onerror = () => end(() => fail(new Error("worker")));
        worker.onmessage = ({ data }) => {
            if (data.error) end(() => fail(new Error(data.error)));
            else if (data.bytes) end(() => ok(new Blob([data.bytes], { type: GIF_MIME })));
            else progress(data.done, data.total);
        };
        blob.arrayBuffer()
            .then((bytes) => {
                if (!signal.aborted)
                    worker.postMessage(
                        { bytes, type: blob.type, caption, lang: document.documentElement.lang },
                        [bytes],
                    );
            })
            .catch((e) => end(() => fail(e)));
    });

export async function exportGif(
    o: Option,
    labels: FlowCopy,
    caption: string,
    stop: AbortController,
    send: boolean,
    original: () => void,
) {
    const cancel = { label: labels.cancel, run: () => stop.abort() };
    let step = -1;
    const progress = (done: number, total: number) => {
        const next = Math.floor((done * 10) / total);
        if (next !== step)
            notify(`${labels.loading} ${(step = next) * 10}%`, false, cancel, undefined, true);
    };
    try {
        if (!supported) throw new Error("unsupported");
        hide();
        notify(labels.loading, false, cancel, undefined, true);
        const blob = await mediaBlob(o, stop.signal);
        const meme = file(await encodeGif(blob, caption, progress, stop.signal));
        if (!send) {
            hide();
            save(meme);
            return true;
        }
        return await new Promise<boolean>((ok) =>
            notify(
                labels.done,
                false,
                {
                    label: labels.share,
                    run: () =>
                        navigator.share({ files: [meme] }).then(
                            () => ok(true),
                            (e) => {
                                if (e.name !== "AbortError") notify(labels.retry, true);
                                ok(false);
                            },
                        ),
                },
                undefined,
                true,
            ),
        );
    } catch {
        if (!stop.signal.aborted)
            notify(labels.previewOnly, true, { label: labels.download, run: original });
        return false;
    }
}

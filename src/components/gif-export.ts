import type { Preset } from "../ascii/index.ts";
import { GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { hide, notify } from "./flow-browser.ts";
import { file, mediaBlob, save } from "./flow-media.ts";

async function capped(response: Response) {
    const reader = response.body?.getReader();
    if (!reader) throw new Error("size");
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let bytes = Number(response.headers.get("content-length"));
    if (!gifCeiling({ bytes })) {
        bytes = 0;
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            bytes += chunk.value.length;
            if (gifCeiling({ bytes })) break;
            parts.push(chunk.value as Uint8Array<ArrayBuffer>);
        }
    }
    if (gifCeiling({ bytes })) {
        void reader.cancel();
        throw new Error("size");
    }
    return new Blob(parts, { type: response.headers.get("content-type") ?? "" });
}

const supported = "ImageDecoder" in self && "Worker" in self;

const encodeGif = (
    blob: Blob,
    caption: string,
    progress: (done: number, total: number) => void,
    signal: AbortSignal,
    preset?: Preset,
    first?: (frame: Blob) => void,
) =>
    new Promise<Blob>((ok, fail) => {
        const worker = preset
            ? new Worker(new URL("./ascii-worker.ts", import.meta.url), { type: "module" })
            : new Worker(new URL("./gif-worker.ts", import.meta.url), { type: "module" });
        const end = (settle: () => void) => {
            worker.terminate();
            settle();
        };
        signal.addEventListener("abort", () => end(() => fail(signal.reason)), { once: true });
        worker.onerror = () => end(() => fail(new Error("worker")));
        worker.onmessage = ({ data }) => {
            if (data.error) end(() => fail(new Error(data.error)));
            else if (data.bytes) end(() => ok(new Blob([data.bytes], { type: GIF_MIME })));
            else if (data.blob) end(() => ok(data.blob));
            else if (data.first) first?.(data.first);
            else progress(data.done, data.total);
        };
        blob.arrayBuffer()
            .then((bytes) => {
                if (!signal.aborted)
                    worker.postMessage(
                        {
                            bytes,
                            type: blob.type,
                            caption,
                            lang: document.documentElement.lang,
                            preset,
                        },
                        [bytes],
                    );
            })
            .catch((e) => end(() => fail(e)));
    });

let owner: object | undefined;

function snackbar(labels: FlowCopy, stop: AbortController) {
    const me = {};
    const cancel = { label: labels.cancel, run: () => stop.abort() };
    const show = (text: string, action: { label: string; run: () => unknown }) => {
        owner = me;
        hide();
        notify(text, false, action, undefined, true);
    };
    const end = (clear: boolean) => {
        if (owner !== me) return;
        owner = undefined;
        if (clear) hide();
    };
    let step = -1;
    const progress = (done: number, total: number) => {
        const next = Math.floor((done * 100) / total / GIF_EXPORT.progressPct);
        if (next === step || (owner && owner !== me)) return;
        show(`${labels.loading} ${(step = next) * GIF_EXPORT.progressPct}%`, cancel);
    };
    return { show, progress, cancel, end };
}

export async function asciiVersion(
    o: Option,
    labels: FlowCopy,
    preset: Preset,
    stop: AbortController,
    first: (frame: Blob) => void,
) {
    const gif = o.mime === GIF_MIME;
    const { show, progress, cancel, end } = snackbar(labels, stop);
    try {
        if (gif) show(labels.loading, cancel);
        const blob = await mediaBlob(o, stop.signal, gif ? capped : undefined);
        const out = await encodeGif(blob, "", progress, stop.signal, preset, first);
        end(true);
        return out;
    } catch (error) {
        if (!stop.signal.aborted) notify(labels.retry, true);
        throw error;
    } finally {
        end(false);
        stop.abort();
    }
}

export async function exportGif(
    o: Option,
    labels: FlowCopy,
    caption: string,
    stop: AbortController,
    send: boolean,
    original: () => void,
    preset?: Preset,
) {
    const { show, progress, cancel, end } = snackbar(labels, stop);
    try {
        if (!supported) throw new Error("unsupported");
        show(labels.loading, cancel);
        const blob = await mediaBlob(o, stop.signal, capped);
        const meme = file(await encodeGif(blob, caption, progress, stop.signal, preset));
        if (!send) {
            end(true);
            save(meme);
            stop.abort();
            return true;
        }
        return await new Promise<boolean>((ok) =>
            show(labels.done, {
                label: labels.share,
                run: () => {
                    stop.abort();
                    return navigator.share({ files: [meme] }).then(
                        () => ok(true),
                        (e) => {
                            if (e.name !== "AbortError") notify(labels.retry, true);
                            ok(false);
                        },
                    );
                },
            }),
        );
    } catch {
        if (!stop.signal.aborted)
            notify(labels.previewOnly, true, { label: labels.download, run: original });
        stop.abort();
        return false;
    } finally {
        end(false);
    }
}

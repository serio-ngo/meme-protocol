import type { Preset, Slot } from "../ascii/index.ts";
import { ASCII, ASCII_MEMES, GIF_EXPORT, GIF_MIME, gifCeiling } from "../lib/config.ts";
import type { Option } from "../lib/rounds.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { hide, notify } from "./flow-browser.ts";
import { file, mediaBlob, save } from "./flow-media.ts";
import type { Send } from "./gif-frames.ts";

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

export type Own = {
    caption: string;
    slots?: readonly Slot[];
    upload?: boolean;
    square?: boolean;
    join?: { o: Option; caption: string; place: number };
};
type Extra = {
    slots?: readonly Slot[];
    animated?: boolean;
    frames?: ImageBitmap[];
    delay?: number;
    square?: boolean;
    join?: { bytes: ArrayBuffer; type: string; caption: string; place: number };
};

const seeked = (video: HTMLVideoElement, time: number, signal: AbortSignal) =>
    new Promise((ok, fail) => {
        const stop = () => fail(new Error("media"));
        const timer = setTimeout(stop, ASCII_MEMES.upload.seekMs);
        signal.addEventListener("abort", stop, { once: true });
        video.addEventListener(
            "seeked",
            (e) => {
                clearTimeout(timer);
                signal.removeEventListener("abort", stop);
                ok(e);
            },
            { once: true },
        );
        video.currentTime = time;
    });

async function videoFrames(blob: Blob, signal: AbortSignal) {
    const video = document.createElement("video");
    video.muted = video.playsInline = true;
    video.preload = "auto";
    video.src = URL.createObjectURL(blob);
    const nudge = setTimeout(() => video.play().catch(() => {}), ASCII_MEMES.upload.nudgeMs);
    try {
        await new Promise((ok, fail) => {
            video.onloadeddata = ok;
            video.onerror = () => fail(new Error("media"));
            setTimeout(video.onerror, ASCII_MEMES.upload.seekMs);
            signal.addEventListener("abort", () => fail(signal.reason), { once: true });
        });
        clearTimeout(nudge);
        video.pause();
        if (!Number.isFinite(video.duration)) await seeked(video, Number.MAX_SAFE_INTEGER, signal);
        const { seconds, fps } = ASCII_MEMES.upload;
        const length = Math.min(video.duration || 0, seconds);
        const count = Math.max(1, Math.min(GIF_EXPORT.frames, Math.floor(length * fps)));
        const { videoWidth: w, videoHeight: h } = video;
        const fit = Math.min(1, Math.sqrt(GIF_EXPORT.pixels / (count * w * h)));
        const size = {
            resizeWidth: Math.max(1, Math.floor(w * fit)),
            resizeHeight: Math.max(1, Math.floor(h * fit)),
            resizeQuality: "high" as const,
        };
        const frames: ImageBitmap[] = [];
        for (let i = 0; i < count && !signal.aborted; i++) {
            await seeked(video, Math.min((i + 0.5) / fps, Math.max(0, length - 0.01)), signal);
            frames.push(await createImageBitmap(video, size));
        }
        if (!signal.aborted) return frames;
        frames.forEach((f) => f.close());
        throw signal.reason;
    } finally {
        URL.revokeObjectURL(video.src);
    }
}

async function area(blob: Blob) {
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    try {
        await new Promise((ok, fail) => {
            img.onload = ok;
            img.onerror = () => fail(new Error("media"));
        });
        return img.naturalWidth * img.naturalHeight;
    } finally {
        URL.revokeObjectURL(img.src);
    }
}

function inline(module: Promise<{ run: (job: never, send: Send) => Promise<unknown> }>) {
    let live = true;
    const worker = {
        onmessage: undefined as ((e: { data: object }) => void) | undefined,
        onerror: () => {},
        terminate: () => void (live = false),
        postMessage: (job: object) => {
            const send: Send = (data) => {
                if (!live) throw new Error("stopped");
                worker.onmessage?.({ data });
                return new Promise((ok) => setTimeout(ok));
            };
            module
                .then((m) => m.run(job as never, send))
                .catch((error: Error) => live && send({ error: error.message }));
        },
    };
    return worker as unknown as Worker;
}

function startWorker(ascii: boolean) {
    if (!("OffscreenCanvas" in self && "Worker" in self))
        return inline(ascii ? import("./ascii-worker.ts") : import("./gif-worker.ts"));
    return ascii
        ? new Worker(new URL("./ascii-worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("./gif-worker.ts", import.meta.url), { type: "module" });
}

let busy = 0;
const queue = new Set<() => void>();
async function turn<T>(signal: AbortSignal, run: () => Promise<T>) {
    if (busy < ASCII.parallel) busy++;
    else
        await new Promise<void>((ok, fail) => {
            queue.add(ok);
            const leave = () => queue.delete(ok) && fail(signal.reason);
            signal.addEventListener("abort", leave, { once: true });
            if (signal.aborted) leave();
        });
    try {
        return await run();
    } finally {
        const [next] = queue;
        if (next) {
            queue.delete(next);
            next();
        } else busy--;
    }
}

const encodeGif = (
    blob: Blob,
    caption: string,
    progress: (done: number, total: number) => void,
    signal: AbortSignal,
    preset?: Preset,
    first?: (frame: Blob) => void,
    extra: Extra = {},
) =>
    new Promise<Blob>((ok, fail) => {
        const worker = startWorker(!!preset);
        const end = (settle: () => void) => {
            worker.terminate();
            settle();
        };
        signal.addEventListener("abort", () => end(() => fail(signal.reason)), { once: true });
        if (signal.aborted) return end(() => fail(signal.reason));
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
                            ...extra,
                        },
                        [bytes, ...(extra.frames ?? []), ...(extra.join ? [extra.join.bytes] : [])],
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
    own?: Own,
) {
    const gif = o.mime === GIF_MIME;
    const video = o.mime.startsWith("video/");
    let frames: ImageBitmap[] | undefined;
    const { show, progress, cancel, end } = snackbar(labels, stop);
    try {
        if (gif || video) show(labels.loading, cancel);
        const blob = await mediaBlob(o, stop.signal, gif ? capped : undefined);
        const over = own?.upload && !video && gifCeiling({ pixels: await area(blob) });
        if (over) throw new Error(over);
        const join = own?.join;
        const other = join && (await mediaBlob(join.o, stop.signal));
        const extra: Extra = video
            ? {
                  frames: (frames = await videoFrames(blob, stop.signal)),
                  delay: 1000 / ASCII_MEMES.upload.fps,
              }
            : {
                  animated: own?.upload && "ImageDecoder" in self,
                  square: own?.square,
                  join: other && {
                      bytes: await other.arrayBuffer(),
                      type: other.type,
                      caption: join.caption,
                      place: join.place,
                  },
              };
        const caption = own?.caption ?? "";
        const out = await turn(stop.signal, () =>
            encodeGif(blob, caption, progress, stop.signal, preset, first, {
                ...extra,
                slots: own?.slots,
            }),
        );
        end(true);
        return out;
    } catch (error) {
        frames?.forEach((f) => f.close());
        if (stop.signal.aborted) throw stop.signal.reason;
        notify(labels.retry, true);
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

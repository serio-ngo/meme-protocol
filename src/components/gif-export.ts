import type { Preset, Slot } from "../ascii/index.ts";
import type { Clip, Decoded } from "./ascii-worker.ts";
import { ASCII, ASCII_MEMES, GIF_MIME, gifCeiling } from "../lib/config.ts";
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
    video?: boolean;
    square?: boolean;
    join?: { bytes?: ArrayBuffer; type?: string; caption: string; place: number };
};
export type Store = { source?: Decoded & { type: string }; clips: Map<string, Clip> };
const input = async (o: Option, signal: AbortSignal, store?: Store, read?: typeof capped) =>
    store?.source ? new Blob([], { type: store.source.type }) : await mediaBlob(o, signal, read);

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

async function plays(video: HTMLVideoElement, signal: AbortSignal) {
    const start = async () => "requestVideoFrameCallback" in video && (await video.play(), true);
    const playing = await start().catch(() => false);
    signal.throwIfAborted();
    return playing;
}

function brake(video: HTMLVideoElement, gap: number) {
    let dropped = 0;
    return (time: number, last: number) => {
        const { droppedVideoFrames: now } = video.getVideoPlaybackQuality();
        const lost = now > dropped && time > (last + 2) * gap && video.playbackRate > 1;
        dropped = now;
        if (!lost) return false;
        video.playbackRate /= 2;
        video.currentTime = (last + 1) * gap;
        return true;
    };
}

function shooter(video: HTMLVideoElement, count: number, gap: number, size: ImageBitmapOptions) {
    const shots: Promise<{ time: number; image: ImageBitmap } | undefined>[] = [];
    const slowed = brake(video, gap);
    let last = -1;
    const shoot = (time: number) => {
        if (slowed(time, last)) return true;
        const slot = Math.floor(time / gap + 0.01);
        if (slot > last && slot < count)
            shots.push(
                createImageBitmap(video, size)
                    .then((image) => ({ time, image }))
                    .catch(() => undefined),
            );
        last = Math.max(last, slot);
        return slot < count;
    };
    const taken = async () => (await Promise.all(shots)).filter((shot) => !!shot);
    return { shoot, taken };
}

async function played(
    video: HTMLVideoElement,
    count: number,
    gap: number,
    size: ImageBitmapOptions,
    signal: AbortSignal,
) {
    const { shoot, taken } = shooter(video, count, gap, size);
    let idle: ReturnType<typeof setTimeout> | undefined;
    const follow = () => {
        clearTimeout(idle);
        if (document.hidden) return video.pause();
        const stall = () => video.dispatchEvent(new Event("error"));
        idle = setTimeout(stall, ASCII_MEMES.upload.seekMs);
        if (video.paused && !video.ended) void video.play().catch(() => {});
    };
    video.playbackRate = ASCII_MEMES.upload.rate;
    try {
        shoot(0);
        const still = !(await plays(video, signal));
        for (let i = 1; still && i < count; i++) {
            await seeked(video, i * gap, signal);
            shoot(i * gap);
        }
        if (still) return await taken();
        document.addEventListener("visibilitychange", follow);
        await new Promise<void>((ok, fail) => {
            const next = (_: number, { mediaTime }: VideoFrameCallbackMetadata) => {
                if (!shoot(mediaTime)) return ok();
                follow();
                video.requestVideoFrameCallback(next);
            };
            video.onended = () => video.ended && ok();
            if (video.ended) return ok();
            video.onerror = () => fail(new Error("media"));
            signal.addEventListener("abort", () => fail(signal.reason), { once: true });
            video.requestVideoFrameCallback(next);
            follow();
        });
        return await taken();
    } catch (error) {
        void taken().then((all) => all.forEach(({ image }) => image.close()));
        throw error;
    } finally {
        document.removeEventListener("visibilitychange", follow);
        clearTimeout(idle);
    }
}

async function videoFrames(url: string, signal: AbortSignal) {
    const { seconds, fps, frames: most, pixels, seekMs, nudgeMs } = ASCII_MEMES.upload;
    const video = document.createElement("video");
    video.muted = video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    const nudge = setTimeout(() => video.play().catch(() => {}), nudgeMs);
    try {
        await new Promise((ok, fail) => {
            video.onloadeddata = ok;
            video.onerror = () => fail(new Error("media"));
            setTimeout(video.onerror, seekMs);
            signal.addEventListener("abort", () => fail(signal.reason), { once: true });
        });
        clearTimeout(nudge);
        video.pause();
        if (!Number.isFinite(video.duration)) await seeked(video, Number.MAX_SAFE_INTEGER, signal);
        const length = Math.min(video.duration || 0, seconds);
        await seeked(video, 0, signal);
        const count = Math.max(1, Math.min(most, Math.floor(length * fps)));
        const gap = Math.max(1 / fps, length / count);
        const { videoWidth: w, videoHeight: h } = video;
        const fit = Math.min(1, Math.sqrt(pixels / (count * w * h)));
        const size = {
            resizeWidth: Math.max(1, Math.floor(w * fit)),
            resizeHeight: Math.max(1, Math.floor(h * fit)),
            resizeQuality: "high" as const,
        };
        const shots = await played(video, count, gap, size, signal);
        if (!shots.length) throw new Error("media");
        const starts = [0, ...shots.slice(1).map(({ time }) => time), length];
        return {
            frames: shots.map(({ image }) => image),
            delays: shots.map((_, i) => ((starts[i + 1] ?? 0) - (starts[i] ?? 0)) * 1000),
        };
    } finally {
        video.removeAttribute("src");
        video.load();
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
    signal: AbortSignal,
    preset?: Preset,
    first?: (frame: Blob) => void,
    extra: Extra = {},
    store?: Store,
) =>
    new Promise<Blob>((ok, fail) => {
        const key = JSON.stringify([preset, extra.join?.place]);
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
            else if (data.clip && store) {
                store.clips.set(key, data.clip);
                const images: ImageBitmap[] | undefined = data.images;
                if (store.source) images?.forEach((f) => f.close());
                else if (images) {
                    const { frames, repeat } = data.clip as Clip;
                    const delays = frames.map(({ delay }) => delay);
                    store.source = { frames: images, delays, repeat, type: blob.type };
                }
            }
        };
        blob.arrayBuffer()
            .then((bytes) => {
                const clip = store?.clips.get(key);
                const source = clip ? undefined : store?.source;
                if (!signal.aborted)
                    worker.postMessage(
                        {
                            bytes,
                            type: blob.type,
                            caption,
                            lang: document.documentElement.lang,
                            preset,
                            ...extra,
                            source,
                            clip,
                        },
                        [bytes, ...(extra.join?.bytes ? [extra.join.bytes] : [])],
                    );
            })
            .catch((e) => end(() => fail(e)));
    });

export async function asciiVersion(
    o: Option,
    labels: FlowCopy,
    preset: Preset,
    stop: AbortController,
    store: Store,
    first: (frame: Blob) => void,
    own?: Own,
) {
    const gif = o.mime === GIF_MIME;
    const video = o.mime.startsWith("video/") && o.url.startsWith("blob:");
    try {
        const blob = video
            ? new Blob([], { type: o.mime })
            : await input(o, stop.signal, store, gif ? capped : undefined);
        const over =
            own?.upload && !video && !store.source && gifCeiling({ pixels: await area(blob) });
        if (over) throw new Error(over);
        if (video && !store.source) {
            const shot = await videoFrames(o.url, stop.signal);
            if (stop.signal.aborted) shot.frames.forEach((f) => f.close());
            stop.signal.throwIfAborted();
            store.source = { ...shot, repeat: 0, type: o.mime };
        }
        const join = own?.join;
        const other = join && !store.source ? await mediaBlob(join.o, stop.signal) : undefined;
        const extra: Extra = {
            video,
            animated: video || (own?.upload && "ImageDecoder" in self),
            square: own?.square,
            join: join && {
                bytes: await other?.arrayBuffer(),
                type: other?.type,
                caption: join.caption,
                place: join.place,
            },
        };
        const caption = own?.caption ?? "";
        const out = await turn(stop.signal, () =>
            encodeGif(
                blob,
                caption,
                stop.signal,
                preset,
                first,
                { ...extra, slots: own?.slots },
                store,
            ),
        );
        return out;
    } catch (error) {
        if (stop.signal.aborted) throw stop.signal.reason;
        notify(labels.retry, true);
        throw error;
    } finally {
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
    store: Store,
    preset: Preset | undefined,
    encoded: () => void,
) {
    try {
        hide();
        const used = preset && store;
        const blob = await input(o, stop.signal, used, capped);
        const meme = file(await encodeGif(blob, caption, stop.signal, preset, undefined, {}, used));
        if (!send) {
            save(meme);
            stop.abort();
            return true;
        }
        encoded();
        return await new Promise<boolean>((ok) => {
            const run = () => {
                stop.abort();
                return navigator.share({ files: [meme] }).then(
                    () => ok(true),
                    (e) => {
                        if (e.name !== "AbortError") notify(labels.retry, true);
                        ok(false);
                    },
                );
            };
            hide();
            notify(labels.done, false, { label: labels.share, run }, undefined, true);
        });
    } catch {
        if (!stop.signal.aborted)
            notify(labels.previewOnly, true, { label: labels.download, run: original });
        stop.abort();
        return false;
    }
}

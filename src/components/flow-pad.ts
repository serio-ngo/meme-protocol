import { CONFIG, EMOTIONS, type Emotion } from "../lib/config.ts";
import { $ } from "./flow-browser.ts";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export const emotionAt = (x: number, y: number): Emotion => {
    const value = (d: number) => Math.round(Math.max(0, d) * 2 * CONFIG.EMOTION_MAX);
    return {
        joy: value(x - 0.5),
        sadness: value(0.5 - x),
        surprise: value(0.5 - y),
        calm: value(y - 0.5),
    };
};

export const mood = (e: Emotion) => {
    const top = EMOTIONS.reduce((best, key) => (e[key] > e[best] ? key : best), EMOTIONS[0]);
    return e[top] > CONFIG.MOOD_MIN ? top : null;
};

export function bindPad(onRelease: () => void, busy: () => boolean) {
    const pad = $("pad");
    const rangeX = $<HTMLInputElement>("pad-x");
    const rangeY = $<HTMLInputElement>("pad-y");
    const labels = pad.querySelectorAll<HTMLElement>("[data-emotion]");
    let x = 0.5;
    let y = 0.5;
    let chosen = false;
    let saved: readonly [number, number] = [x, y];
    let start: { x: number; y: number; id: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let release: ReturnType<typeof setTimeout> | undefined;

    const phase = (value: string) => (pad.dataset.phase = value);
    function place(nx: number, ny: number, active: boolean) {
        x = clamp(nx);
        y = clamp(ny);
        pad.style.setProperty("--x", String(x));
        pad.style.setProperty("--y", String(y));
        const sync = pad.dataset.phase !== "hover";
        if (sync) {
            rangeX.value = String(Math.round(x * CONFIG.EMOTION_MAX));
            rangeY.value = String(Math.round((1 - y) * CONFIG.EMOTION_MAX));
            rangeX.ariaValueText = rangeY.ariaValueText = null;
        }
        const e = emotionAt(x, y);
        for (const label of labels) {
            const key = label.dataset.emotion as keyof Emotion;
            const v = e[key];
            if (v && sync)
                (key === "joy" || key === "sadness" ? rangeX : rangeY).ariaValueText =
                    `${label.textContent} ${v}`;
            label.style.opacity = active
                ? String(Math.min(1, CONFIG.PAD_LABEL.base + v / CONFIG.PAD_LABEL.scale))
                : "";
            label.classList.toggle("strong", active && v > CONFIG.PAD_LABEL.strong);
        }
    }
    const at = (e: PointerEvent) => {
        const r = pad.getBoundingClientRect();
        return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
    };
    function cancel() {
        clearTimeout(timer);
        start = null;
        phase(chosen ? "set" : "idle");
        place(...saved, false);
    }

    pad.addEventListener("pointerdown", (e) => {
        if (busy() || e.button !== 0 || pad.dataset.phase === "sent") return;
        clearTimeout(timer);
        start = { x: e.clientX, y: e.clientY, id: e.pointerId };
        place(...at(e), true);
        phase("hold");
        timer = setTimeout(() => {
            if (!start) return;
            try {
                pad.setPointerCapture(start.id);
            } catch {
                return cancel();
            }
            (document.activeElement as HTMLElement | null)?.blur();
            phase("drag");
        }, CONFIG.PAD_HOLD_MS);
    });
    pad.addEventListener("pointermove", (e) => {
        if (pad.dataset.phase === "drag") place(...at(e), true);
        else if (
            pad.dataset.phase === "hold" &&
            start &&
            Math.hypot(e.clientX - start.x, e.clientY - start.y) > CONFIG.PAD_SLOP_PX
        )
            cancel();
        else if (
            e.buttons === 0 &&
            !start &&
            e.pointerType !== "touch" &&
            !busy() &&
            pad.dataset.phase !== "sent"
        ) {
            phase("hover");
            place(...at(e), true);
        }
    });
    pad.addEventListener("pointerleave", () => pad.dataset.phase === "hover" && cancel());
    pad.addEventListener("pointerup", () => {
        if (pad.dataset.phase !== "drag") return start && cancel();
        clearTimeout(timer);
        start = null;
        chosen = true;
        saved = [x, y];
        place(x, y, false);
        phase("sent");
        release = setTimeout(onRelease, CONFIG.PAD_PULSE_MS);
    });
    pad.addEventListener("pointercancel", () => start && cancel());
    pad.addEventListener(
        "touchmove",
        (e) => {
            if (pad.dataset.phase === "drag") e.preventDefault();
        },
        { passive: false },
    );
    pad.addEventListener("contextmenu", (e) => {
        if (start) e.preventDefault();
    });
    for (const range of [rangeX, rangeY])
        range.addEventListener("input", () => {
            chosen = true;
            place(
                Number(rangeX.value) / CONFIG.EMOTION_MAX,
                1 - Number(rangeY.value) / CONFIG.EMOTION_MAX,
                true,
            );
            saved = [x, y];
            phase("set");
        });

    return {
        get point() {
            return saved;
        },
        emotion: () => (chosen ? emotionAt(...saved) : null),
        settle() {
            clearTimeout(release);
            cancel();
        },
        reset() {
            clearTimeout(release);
            chosen = false;
            saved = [0.5, 0.5];
            cancel();
        },
    };
}

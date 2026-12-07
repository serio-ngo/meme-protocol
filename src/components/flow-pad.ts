import { CONFIG, EMOTIONS, type Emotion, type MediaFilter, type Mode } from "../lib/config.ts";
import { $ } from "./flow-browser.ts";

export type RoundBody = {
    mode: Mode;
    emotion: Emotion | null;
    media: MediaFilter;
    example_id?: string;
    text?: string;
    exclude?: string[];
};

// Keep the next request in memory only while these results are open.
export const nextReroll = (body: RoundBody, shown: string[]) => ({
    ...body,
    exclude: [...new Set([...(body.exclude ?? []), ...shown])],
});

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

export function rerollEmotion(
    original: Emotion | null,
    direction: keyof typeof CONFIG.REROLL,
): Emotion {
    const emotion = { ...(original ?? emotionAt(0.5, 0.5)) };
    for (const key of CONFIG.REROLL[direction])
        emotion[key] = Math.min(CONFIG.EMOTION_MAX, emotion[key] + CONFIG.REROLL_EMOTION_STEP);
    return emotion;
}

export const mood = (e: Emotion) => {
    const top = EMOTIONS.reduce((best, key) => (e[key] > e[best] ? key : best), EMOTIONS[0]);
    return e[top] > CONFIG.MOOD_MIN ? top : null;
};

export function bindPad(onRelease: () => void, busy: () => boolean) {
    const pad = $("pad");
    const rangeX = $<HTMLInputElement>("pad-x");
    const rangeY = $<HTMLInputElement>("pad-y");
    const labels = pad.parentElement!.querySelectorAll<HTMLElement>("[data-emotion]");
    const resetButton = $("pad-reset");
    let x = 0.5;
    let y = 0.5;
    let chosen = false;
    let saved: readonly [number, number] = [x, y];
    let held = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let release: ReturnType<typeof setTimeout> | undefined;

    const phase = (value: string) => {
        pad.dataset.phase = value;
        pad.toggleAttribute("data-chosen", chosen);
    };
    function place(nx: number, ny: number, active: boolean) {
        const sync = pad.dataset.phase !== "hover";
        const [px, py] = [clamp(nx), clamp(ny)];
        pad.style.setProperty(sync ? "--x" : "--hx", String(px));
        pad.style.setProperty(sync ? "--y" : "--hy", String(py));
        if (!sync) return;
        x = px;
        y = py;
        rangeX.value = String(Math.round(x * CONFIG.EMOTION_MAX));
        rangeY.value = String(Math.round((1 - y) * CONFIG.EMOTION_MAX));
        rangeX.ariaValueText = rangeY.ariaValueText = null;
        const e = emotionAt(x, y);
        for (const label of labels) {
            const key = label.dataset.emotion as keyof Emotion;
            const v = e[key];
            if (v)
                (key === "joy" || key === "sadness" ? rangeX : rangeY).ariaValueText =
                    `${label.textContent.trim()} ${v}`;
            label.classList.toggle("strong", active && v > CONFIG.PAD_LABEL.strong);
        }
    }
    const at = (e: PointerEvent) => {
        const r = pad.getBoundingClientRect();
        const p = CONFIG.PAD_INSET_PX;
        return [
            (e.clientX - r.left - p) / (r.width - 2 * p),
            (e.clientY - r.top - p) / (r.height - 2 * p),
        ] as const;
    };
    function cancel() {
        clearTimeout(timer);
        held = false;
        phase(chosen ? "set" : "idle");
        place(...saved, false);
    }

    pad.addEventListener("pointerdown", (e) => {
        if (busy() || e.button !== 0 || pad.dataset.phase === "sent") return;
        clearTimeout(timer);
        try {
            pad.setPointerCapture(e.pointerId);
        } catch {
            return;
        }
        (document.activeElement as HTMLElement | null)?.blur();
        held = true;
        phase("hold");
        place(...at(e), true);
        timer = setTimeout(() => held && phase("drag"), CONFIG.PAD_HOLD_MS);
    });
    pad.addEventListener("pointermove", (e) => {
        if (held) place(...at(e), true);
        else if (
            e.buttons === 0 &&
            e.pointerType !== "touch" &&
            !busy() &&
            pad.dataset.phase !== "sent"
        ) {
            phase("hover");
            place(...at(e), true);
        }
    });
    pad.addEventListener("pointerleave", () => pad.dataset.phase === "hover" && cancel());
    pad.addEventListener("pointerup", (e) => {
        if (!held) return;
        const send = pad.dataset.phase === "drag";
        place(...at(e), false);
        clearTimeout(timer);
        held = false;
        chosen = true;
        saved = [x, y];
        phase(send ? "sent" : "set");
        if (send) release = setTimeout(onRelease, CONFIG.PAD_PULSE_MS);
    });
    for (const type of ["pointercancel", "lostpointercapture"])
        pad.addEventListener(type, () => held && cancel());
    pad.addEventListener(
        "touchmove",
        (e) => {
            if (held) e.preventDefault();
        },
        { passive: false },
    );
    pad.addEventListener("contextmenu", (e) => {
        if (held) e.preventDefault();
    });
    for (const range of [rangeX, rangeY])
        range.addEventListener("input", () => {
            chosen = true;
            phase("set");
            place(
                Number(rangeX.value) / CONFIG.EMOTION_MAX,
                1 - Number(rangeY.value) / CONFIG.EMOTION_MAX,
                true,
            );
            saved = [x, y];
        });

    function reset() {
        clearTimeout(release);
        chosen = false;
        saved = [0.5, 0.5];
        cancel();
    }
    resetButton.addEventListener("click", () => {
        if (busy()) return;
        reset();
        rangeX.focus();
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
        reset,
    };
}

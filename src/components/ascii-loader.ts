import { ASCII, ASCII_ART, BRAND } from "../lib/config.ts";
import { createBoard, starts } from "../ascii/board.ts";

const { cols, spread, shimmer, frameMs, holdMs, revealMs, cellMs } = ASCII.loader;
const [least] = ASCII.loader.ink;
const logo = new Image();
logo.src = BRAND.logoOnDark;

export function createLoader(tile: HTMLElement, img: HTMLImageElement) {
    const canvas = document.createElement("canvas");
    canvas.className = "ascii-loader";
    canvas.ariaHidden = "true";
    const board = createBoard(
        canvas,
        logo,
        { ...ASCII.loader, weight: ASCII_ART.weight, family: ASCII_ART.font },
        { paper: BRAND.night, field: true },
    );
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let goal: Uint8ClampedArray | undefined;
    let at: number[] = [];
    let [cells, shownAt, revealAt, last, raf] = [0, 0, 0, 0, 0];
    const stop = () => {
        cancelAnimationFrame(raf);
        seen.disconnect();
        canvas.remove();
    };
    const step = (now: number) => {
        if (goal && now - shownAt >= holdMs) {
            revealAt ||= now;
            const colours = goal;
            at.forEach((from, i) => board.morph(i, (now - revealAt - from) / cellMs, colours));
            if (calm || now - revealAt >= revealMs) stop();
        } else if (!calm)
            for (let n = cells * shimmer; n > 0; n--) board.rest(Math.floor(Math.random() * cells));
    };
    const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (now - last < frameMs) return;
        shownAt ||= now;
        step((last = now));
    };
    const seen = new IntersectionObserver((entries) => {
        cancelAnimationFrame(raf);
        if (entries.at(-1)?.isIntersecting) raf = requestAnimationFrame(frame);
    });
    const start = async (ratio: number) => {
        [shownAt, revealAt, goal] = [0, 0, undefined];
        cells = board.lay(ratio);
        tile.appendChild(canvas);
        seen.observe(canvas);
        await logo.decode().catch(() => {});
        if (!goal) cells = board.lay(ratio);
    };
    const reveal = async () => {
        if (!canvas.parentNode || goal) return;
        const { src } = img;
        await Promise.all([img.decode(), logo.decode()]).catch(() => {});
        if (!canvas.parentNode || goal || img.src !== src) return;
        if (!img.naturalWidth) return stop();
        cells = board.lay(img.naturalHeight / img.naturalWidth);
        goal = board.sample(img, cols, cells / cols);
        at = starts(cells, revealMs - cellMs, spread, (i) => board.alpha(i) > least);
    };
    return { start, reveal, stop };
}

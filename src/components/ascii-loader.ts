import { pickOf, starts as later } from "../ascii/board.ts";
import { ASCII, ASCII_ART, BRAND } from "../lib/config.ts";

const { cols, cell, font, width, ramp, noise, solid, dim, fade, spread, shimmer } = ASCII.loader;
const { frameMs, holdMs, revealMs, cellMs } = ASCII.loader;
const [cw, ch] = cell;
const [least, full] = ASCII.loader.ink;
const logo = new Image();
logo.src = BRAND.logoOnDark;

function pixels(image: HTMLImageElement, w: number, h: number, box = [0, 0, w, h]) {
    const context = Object.assign(document.createElement("canvas"), {
        width: w,
        height: h,
    }).getContext("2d");
    if (!context) return new Uint8ClampedArray(w * h * 4);
    context.imageSmoothingQuality = "high";
    const [x = 0, y = 0, dw = w, dh = h] = box;
    if (image.naturalWidth) context.drawImage(image, x, y, dw, dh);
    return context.getImageData(0, 0, w, h).data;
}

const back: string = BRAND.night;
const rgb = (from: Uint8ClampedArray, i: number, k = 1) =>
    `rgb(${[0, 1, 2].map((c) => Math.round((from[i * 4 + c] ?? 0) * k)).join(" ")})`;

function createBoard(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    let mask = new Uint8ClampedArray();
    const put = (i: number, text: string, ink: string, paper = back) => {
        if (!context) return;
        const [x, y] = [(i % cols) * cw, Math.floor(i / cols) * ch];
        context.fillStyle = paper;
        context.fillRect(x, y, cw, ch);
        context.fillStyle = ink;
        context.fillText(text, x + cw / 2, y + ch / 2);
    };
    const alpha = (i: number) => (mask[i * 4 + 3] ?? 0) / 255;
    const rest = (i: number) => {
        const ink = alpha(i);
        if (ink < least) return put(i, pickOf(noise), dim);
        put(
            i,
            ink > full ? pickOf(solid) : (ramp[Math.round(ink * (ramp.length - 1))] ?? "#"),
            rgb(mask, i),
        );
    };
    const lay = (ratio: number) => {
        const rows = Math.max(1, Math.round((cols * ratio * cw) / ch));
        canvas.width = cols * cw;
        canvas.height = rows * ch;
        if (!context) return 0;
        context.font = `${ASCII_ART.weight} ${ch * font}px ${ASCII_ART.font}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        const shape = logo.naturalHeight / logo.naturalWidth || 1;
        const w = cols * width * Math.min(1, ratio / shape);
        const h = (w * shape * cw) / ch;
        mask = pixels(logo, cols, rows, [(cols - w) / 2, (rows - h) / 2, w, h]);
        for (let i = 0; i < cols * rows; i++) rest(i);
        return cols * rows;
    };
    const morph = (i: number, k: number, goal: Uint8ClampedArray) => {
        if (k < 0) return Math.random() < shimmer && rest(i);
        if (k < 1) return put(i, pickOf(noise), rgb(goal, i), rgb(goal, i, k * fade));
        context?.clearRect((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    };
    return { rest, lay, morph, alpha };
}

export function createLoader(tile: HTMLElement, img: HTMLImageElement, done = () => {}) {
    const canvas = document.createElement("canvas");
    canvas.className = "ascii-loader";
    canvas.ariaHidden = "true";
    const board = createBoard(canvas);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let goal: Uint8ClampedArray | undefined;
    let starts: number[] = [];
    let [cells, shownAt, revealAt, last, raf] = [0, 0, 0, 0, 0];
    const stop = () => {
        cancelAnimationFrame(raf);
        seen.disconnect();
        canvas.remove();
        done();
    };
    const step = (now: number) => {
        if (goal && now - shownAt >= holdMs) {
            revealAt ||= now;
            const colours = goal;
            starts.forEach((at, i) => board.morph(i, (now - revealAt - at) / cellMs, colours));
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
        goal = pixels(img, cols, cells / cols);
        starts = later(cells, revealMs - cellMs, spread, (i) => board.alpha(i) > least);
    };
    return { start, reveal, stop };
}

export function cover(box: HTMLElement, done = () => {}) {
    const paper = new Image();
    paper.src = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="${encodeURIComponent(BRAND.background)}"/></svg>`;
    const loader = createLoader(box, paper, done);
    void loader.start(box.clientHeight / box.clientWidth || 1);
    return loader.reveal;
}

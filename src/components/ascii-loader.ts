import { pickOf, starts as later } from "../ascii/board.ts";
import { ASCII, ASCII_ART, BRAND } from "../lib/config.ts";

const { cols, cell, font, width, ramp, noise, solid, fade, spread, shimmer, frameMs } =
    ASCII.loader;
const [cw, ch] = cell;
const [least, full] = ASCII.loader.ink;
const image = (src: string) => Object.assign(new Image(), { src });
const tileLook: Look = { ...ASCII.loader, back: BRAND.night, logo: image(BRAND.logoOnDark) };
const pageLook: Look = {
    ...ASCII.loader,
    ...ASCII_ART.page.look,
    back: BRAND.background,
    dim: BRAND.border,
    logo: image(BRAND.logo),
};
type Look = {
    back: string;
    dim: string;
    logo: HTMLImageElement;
    holdMs: number;
    revealMs: number;
    cellMs: number;
};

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

const rgb = (from: ArrayLike<number>, i: number) =>
    `rgb(${[0, 1, 2].map((c) => Math.round(from[i * 4 + c] ?? 0)).join(" ")})`;

function createBoard(canvas: HTMLCanvasElement, { back, dim, logo }: Look) {
    const context = canvas.getContext("2d");
    const base = [1, 3, 5].map((at) => parseInt(back.slice(at, at + 2), 16));
    const toward = (goal: Uint8ClampedArray, i: number, k: number) =>
        rgb(
            base.map((from, c) => from + ((goal[i * 4 + c] ?? 0) - from) * k),
            0,
        );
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
        if (k < 1) return put(i, pickOf(noise), rgb(goal, i), toward(goal, i, k * fade));
        context?.clearRect((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    };
    return { rest, lay, morph, alpha };
}

export function createLoader(
    tile: HTMLElement,
    img: HTMLImageElement,
    done = () => {},
    look: Look = tileLook,
) {
    const { holdMs, revealMs, cellMs, logo } = look;
    const canvas = document.createElement("canvas");
    canvas.className = "ascii-loader";
    canvas.ariaHidden = "true";
    const board = createBoard(canvas, look);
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
    const [w, h] = [box.clientWidth || 1, box.clientHeight || 1];
    const paper = image(
        `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${encodeURIComponent(BRAND.border)}"/></svg>`,
    );
    const loader = createLoader(box, paper, done, pageLook);
    void loader.start(box.clientHeight / box.clientWidth || 1);
    return loader.reveal;
}

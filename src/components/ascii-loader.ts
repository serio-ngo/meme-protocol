import { pickOf, starts as later } from "../ascii/board.ts";
import { ASCII, ASCII_ART, BRAND } from "../lib/config.ts";

const {
    font,
    ramp,
    noise,
    solid,
    spread,
    shimmer,
    frameMs,
    cell: [stride, high],
} = ASCII.loader;
const [least, full] = ASCII.loader.ink;
const { mark, letter } = ASCII.loader;
type Logo = CanvasImageSource & Pick<HTMLImageElement, "decode">;
type Look = {
    cols: number;
    cell: readonly [number, number];
    back: string;
    dim: string;
    logo: Logo;
    own?: number;
    holdMs: number;
    revealMs: number;
    cellMs: number;
    fade: number;
    bar?: boolean;
};
function drawMark(inks: readonly string[], wide: number): Logo {
    const canvas = document.createElement("canvas");
    const font = `${mark.size * stride}px ${mark.font}`;
    const decode = async () => {
        await document.fonts.load(font, mark.text.join(""));
        const context = canvas.getContext("2d") as CanvasRenderingContext2D;
        [canvas.width, canvas.height] = [wide * stride, mark.rows * high];
        context.font = font;
        mark.text.forEach((text, i) => {
            context.fillStyle = inks[i] ?? "";
            context.fillText(text, 0, mark.baseline * stride);
        });
    };
    return Object.assign(canvas, { decode });
}
const lookOf = (w: number, back: string, dim: string, inks: readonly string[]): Look => {
    const [fewest, most] = ASCII.loader.cols;
    const cols = Math.min(most, Math.max(fewest, Math.round(w / letter)));
    const logo = drawMark(inks, mark.cols);
    return { ...ASCII.loader, cols, back, dim, logo, own: mark.cols, bar: true };
};
const { ms: barMs, upTo, done: barDone, todo: barTodo } = ASCII_ART.page.bar;

function pixels(image: CanvasImageSource, w: number, h: number, box: number[], back?: string) {
    const context = Object.assign(document.createElement("canvas"), {
        width: w,
        height: h,
    }).getContext("2d");
    if (!context) return new Uint8ClampedArray();
    context.imageSmoothingQuality = "high";
    const [x = 0, y = 0, dw = w, dh = h] = box;
    if (back) {
        context.fillStyle = back;
        context.fillRect(0, 0, w, h);
    }
    context.drawImage(image, x, y, dw, dh);
    return context.getImageData(0, 0, w, h).data;
}

const rgb = (from: ArrayLike<number>, i: number) =>
    `rgb(${[0, 1, 2].map((c) => Math.round(from[i * 4 + c] ?? 0)).join(" ")})`;

const blend = (back: string) => {
    const base = [1, 3, 5].map((at) => parseInt(back.slice(at, at + 2), 16));
    return (goal: Uint8ClampedArray, i: number, k: number) =>
        rgb(
            base.map((from, c) => from + ((goal[i * 4 + c] ?? 0) - from) * k),
            0,
        );
};

const barLine = (on: boolean | undefined, start: number, length: number) =>
    new Map(on ? Array.from({ length }, (_, k) => [start + k, k]) : []);

const type = (context: CanvasRenderingContext2D, ch: number) =>
    Object.assign(context, {
        font: `${ASCII_ART.weight} ${ch * font}px ${ASCII_ART.font}`,
        textAlign: "center",
        textBaseline: "middle",
    });

function stamp(g: CanvasRenderingContext2D, look: Look, i: number, at: readonly number[]) {
    const [left = 0, top = 0, fit = 1] = at;
    const { cols, logo } = look;
    const [x, y] = [i % cols, Math.floor(i / cols)];
    const [w, h] = [stride / fit, high / fit];
    g.drawImage(logo, (x - left) * w, (y - top) * h, w, h, x * stride, y * high, stride, high);
}

function createBoard(canvas: HTMLCanvasElement, look: Look) {
    const { cols, cell, own, back, dim, logo, fade, bar, cellMs } = look;
    const [cw, ch] = cell;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    let toward: ReturnType<typeof blend>;
    let mask: Uint8ClampedArray;
    let [line, filled, count, left, top, fit] = [new Map<number, number>(), 0, 0, 0, 0, 1];
    const put = (i: number, text: string, ink: string, paper = back) => {
        const [x, y] = [(i % cols) * cw, Math.floor(i / cols) * ch];
        context.clearRect(x, y, cw, ch);
        context.fillStyle = paper;
        context.fillRect(x, y, cw, ch);
        context.fillStyle = ink;
        context.fillText(text, x + cw / 2, y + ch / 2);
    };
    const alpha = (i: number) => (mask[i * 4 + 3] ?? 0) / 255;
    const rest = (i: number) => {
        const at = line.get(i);
        if (at !== undefined)
            return put(i, at < filled ? barDone : barTodo, at < filled ? BRAND.accent : dim);
        const ink = alpha(i);
        if (ink < least) return put(i, pickOf(noise), dim);
        if (own) return (put(i, "", dim), stamp(context, look, i, [left, top, fit]));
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
        type(context, ch).fillStyle = back;
        toward = blend(context.fillStyle as string);
        fit = Math.min(1, rows / mark.rows);
        const [w, h] = own ? [own * fit, mark.rows * fit] : [cols, rows];
        [left, top] = [Math.round((cols - w) / 2), Math.round((rows - h) / 2)];
        mask = pixels(logo, cols, rows, [left, top, w, h]);
        line = barLine(bar, (Math.ceil(top + h) + 1) * cols + left, w);
        count = cols * rows;
        for (let i = 0; i < count; i++) rest(i);
        return count;
    };
    const morph = (starts: number[], ms: number, goal: Uint8ClampedArray) =>
        starts.forEach((at, i) => {
            const k = (ms - at) / cellMs;
            if (k < 0) return Math.random() < shimmer && rest(i);
            if (k < 1) return put(i, pickOf(noise), rgb(goal, i), toward(goal, i, k * fade));
            context.clearRect((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
            delete starts[i];
        });
    const idle = (share: number) => {
        for (let n = count * shimmer; n > 0; n--) rest(Math.floor(Math.random() * count));
        filled = Math.round(share * line.size);
        line.forEach((_, i) => rest(i));
    };
    return { lay, morph, alpha, idle };
}

function ticker(canvas: HTMLCanvasElement, step: (now: number) => void) {
    let [last, raf] = [0, 0];
    const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        if (now - last >= frameMs) step((last = now));
    };
    const seen = new IntersectionObserver((entries) => {
        cancelAnimationFrame(raf);
        if (entries.at(-1)?.isIntersecting) raf = requestAnimationFrame(frame);
    });
    const stop = () => {
        cancelAnimationFrame(raf);
        seen.disconnect();
    };
    return { start: () => seen.observe(canvas), stop };
}

function contain(img: HTMLImageElement, cols: number, rows: number, back: string) {
    const shape = ((img.naturalHeight / img.naturalWidth) * stride) / high;
    const w = Math.min(cols, rows / shape);
    const h = w * shape;
    return pixels(img, cols, rows, [(cols - w) / 2, (rows - h) / 2, w, h], back);
}

export function createLoader(
    tile: HTMLElement,
    img: HTMLImageElement,
    done = () => {},
    look = lookOf(tile.clientWidth, BRAND.night, ASCII.loader.dim, mark.night),
) {
    const { holdMs, revealMs, cellMs, logo, cols } = look;
    const canvas = document.createElement("canvas");
    canvas.className = "ascii-loader";
    canvas.ariaHidden = "true";
    const board = createBoard(canvas, look);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ready = false;
    let goal = new Uint8ClampedArray();
    let starts: number[] = [];
    let [shownAt, revealAt] = [0, 0];
    const stop = () => {
        ticks.stop();
        sized.disconnect();
        canvas.remove();
        done();
    };
    const step = (now: number) => {
        shownAt ||= now;
        if (ready && now - shownAt >= holdMs) {
            revealAt ||= now;
            board.morph(starts, now - revealAt, goal);
            if (calm || now - revealAt >= revealMs) stop();
        } else if (!calm) board.idle(ready ? 1 : upTo * (1 - Math.exp(-(now - shownAt) / barMs)));
    };
    const ticks = ticker(canvas, step);
    const lay = () => {
        const rows = board.lay(canvas.clientHeight / canvas.clientWidth || 1) / cols;
        if (!ready) return;
        goal = contain(img, cols, rows, look.back);
        starts = later(cols * rows, revealMs - cellMs, spread, (i) => board.alpha(i) > least);
        if (revealAt) board.morph(starts, performance.now() - revealAt, goal);
    };
    const sized = new ResizeObserver(lay);
    const start = async () => {
        [shownAt, revealAt, ready] = [0, 0, false];
        tile.appendChild(canvas);
        sized.disconnect();
        sized.observe(canvas);
        if (!calm) ticks.start();
        await logo.decode().catch(() => {});
        if (!ready) lay();
    };
    const reveal = async () => {
        if (!canvas.parentNode || ready) return;
        const { src } = img;
        await Promise.allSettled([img.decode(), logo.decode()]);
        if (!canvas.parentNode || ready || img.src !== src) return;
        if (!img.naturalWidth) return stop();
        ready = true;
        lay();
        if (calm) ticks.start();
    };
    return { start, reveal, stop, canvas };
}

const svg = (w: number, h: number, fill: string, rects = `<rect width="${w}" height="${h}"/>`) =>
    Object.assign(new Image(), {
        src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="${fill}">${rects}</svg>`)}`,
    });

const partsOf = (logo: Element) =>
    ["::before", "::after"].map((part) => getComputedStyle(logo, part));

export function znak(logo: HTMLElement) {
    let loader: ReturnType<typeof createLoader> | undefined;
    const draw = () => {
        loader?.stop();
        const style = getComputedStyle(logo);
        const wide = parseFloat(style.getPropertyValue("--a-logo-wide"));
        const inks = partsOf(logo).map(({ content, color }) =>
            content === '""' ? "transparent" : color,
        );
        const [fewest] = ASCII.loader.cols;
        const drawing = drawMark(inks, wide);
        loader = createLoader(logo, new Image(), undefined, {
            ...ASCII.loader,
            cols: Math.round((wide * fewest) / mark.cols),
            back: "transparent",
            dim: style.color,
            logo: drawing,
            own: wide,
        });
        void loader.start();
        drawing.decode().then(
            () => (logo.dataset.drawn = ""),
            () => {},
        );
    };
    new ResizeObserver(draw).observe(logo);
    addEventListener("theme", draw);
}

export function cover(box: HTMLElement, done = () => {}) {
    const [w, h] = [box.clientWidth || 1, box.clientHeight || 1];
    const dim = getComputedStyle(box).color;
    const inks = partsOf(document.querySelector(".a-logo") ?? box).map(({ color }) => color);
    const look = lookOf(w, paper(box), dim, inks);
    const loader = createLoader(box, svg(w, h, dim), done, look);
    void loader.start();
    return loader.reveal;
}

const paper = (el: Element): string => {
    const c = getComputedStyle(el).backgroundColor;
    return el.parentElement && c.endsWith(", 0)") ? paper(el.parentElement) : c;
};

export function veil(host: HTMLElement, part: DOMRect, bars: DOMRect[]) {
    const own = host.getBoundingClientRect();
    const { width: w, height: h } = part;
    const [back, { mix, look }] = [paper(host), ASCII_ART.skeleton];
    const rects = bars.map(
        (b) =>
            `<rect x="${b.x - part.x}" y="${b.y - part.y}" width="${b.width}" height="${b.height}"/>`,
    );
    const ink = `color-mix(in srgb, ${getComputedStyle(host).color} ${mix}%, ${back})`;
    const logo = svg(w, h, ink, rects.join(""));
    const loader = createLoader(host, svg(w, h, ink), undefined, {
        ...ASCII.loader,
        ...look,
        cols: Math.max(1, Math.round(w / stride)),
        back,
        dim: back,
        logo,
    });
    loader.canvas.classList.add("veil");
    loader.canvas.style.cssText = `left:${part.x - own.x}px;top:${part.y - own.y}px;width:${w}px;height:${h}px`;
    void loader.start();
    return loader;
}

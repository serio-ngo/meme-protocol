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
    size?: readonly [number, number];
    holdMs: number;
    revealMs: number;
    cellMs: number;
    fade: number;
    bar?: boolean;
};
function drawMark(inks: readonly string[]): Logo {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [mark.cols * stride, mark.rows * high];
    const font = `${mark.size * stride}px ${mark.font}`;
    const decode = async () => {
        await document.fonts.load(font, mark.text.join(""));
        const context = canvas.getContext("2d");
        if (!context) return;
        context.clearRect(0, 0, canvas.width, canvas.height);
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
    const size = [mark.cols, mark.rows] as const;
    return { ...ASCII.loader, cols, back, dim, logo: drawMark(inks), size };
};
const { ms: barMs, upTo, done: barDone, todo: barTodo } = ASCII_ART.page.bar;

function pixels(image: CanvasImageSource, w: number, h: number, ...box: number[]) {
    const context = Object.assign(document.createElement("canvas"), {
        width: w,
        height: h,
    }).getContext("2d");
    if (!context) return new Uint8ClampedArray();
    context.imageSmoothingQuality = "high";
    const [x = 0, y = 0, dw = w, dh = h] = box;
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

function stamp(g: CanvasRenderingContext2D, look: Look, i: number, left: number, top: number) {
    const { cols, logo } = look;
    const [x, y] = [i % cols, Math.floor(i / cols)];
    const from = [(x - left) * stride, (y - top) * high] as const;
    g.drawImage(logo, ...from, stride, high, x * stride, y * high, stride, high);
}

function createBoard(canvas: HTMLCanvasElement, look: Look) {
    const { cols, cell, size, back, dim, logo, fade, bar, cellMs } = look;
    const [cw, ch] = cell;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    let toward: ReturnType<typeof blend>;
    let mask: Uint8ClampedArray;
    let [line, filled, count, left, top] = [new Map<number, number>(), 0, 0, 0, 0];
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
        if (size) return (put(i, "", dim), stamp(context, look, i, left, top));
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
        const [w, h] = size ?? [cols, rows];
        [left, top] = [Math.round((cols - w) / 2), Math.round((rows - h) / 2)];
        mask = pixels(logo, cols, rows, left, top, w, h);
        const y = top + h + 1;
        line = barLine(bar && y < rows, y * cols + left, w);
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
    let goal: Uint8ClampedArray | undefined;
    let starts: number[] = [];
    let [shownAt, revealAt, last, raf] = [0, 0, 0, 0];
    const stop = () => {
        cancelAnimationFrame(raf);
        seen.disconnect();
        canvas.remove();
        done();
    };
    const step = (now: number) => {
        if (goal && now - shownAt >= holdMs) {
            revealAt ||= now;
            board.morph(starts, now - revealAt, goal);
            if (calm || now - revealAt >= revealMs) stop();
        } else if (!calm) board.idle(goal ? 1 : upTo * (1 - Math.exp(-(now - shownAt) / barMs)));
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
        board.lay(ratio);
        tile.appendChild(canvas);
        seen.observe(canvas);
        await logo.decode().catch(() => {});
        if (!goal) board.lay(ratio);
    };
    const reveal = async () => {
        if (!canvas.parentNode || goal) return;
        const { src } = img;
        await Promise.all([img.decode(), logo.decode()]).catch(() => {});
        if (!canvas.parentNode || goal || img.src !== src) return;
        if (!img.naturalWidth) return stop();
        const cells = board.lay(img.naturalHeight / img.naturalWidth);
        goal = pixels(img, cols, cells / cols);
        starts = later(cells, revealMs - cellMs, spread, (i) => board.alpha(i) > least);
    };
    return { start, reveal, stop, canvas };
}

const svg = (w: number, h: number, fill: string, rects = `<rect width="${w}" height="${h}"/>`) =>
    Object.assign(new Image(), {
        src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="${fill}">${rects}</svg>`)}`,
    });

export function cover(box: HTMLElement, done = () => {}) {
    const [w, h] = [box.clientWidth || 1, box.clientHeight || 1];
    const dim = getComputedStyle(box).color;
    const inks = ["::before", "::after"].map(
        (part) => getComputedStyle(document.querySelector(".a-logo") ?? box, part).color,
    );
    const look = lookOf(w, paper(box), dim, inks);
    const loader = createLoader(box, svg(w, h, dim), done, { ...look, bar: true });
    void loader.start(h / w);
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
    void loader.start(h / w);
    return loader;
}

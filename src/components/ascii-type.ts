import { cellText, createBoard, starts } from "../ascii/board.ts";
import { ASCII, ASCII_ART, BRAND } from "../lib/config.ts";
import { shade } from "./ascii-art.ts";

type Mark = [DOMRect, (g: CanvasRenderingContext2D, box: DOMRect) => void];
const [sx, sy] = ASCII_ART.sample;
const sources = new WeakMap<HTMLElement, ChildNode[]>();
const { frameMs, noise, spread, shimmer } = ASCII.loader;
const { showAfterMs, maxMs } = ASCII_ART.page;
const { reveal, cellMs } = ASCII_ART;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const intros: (() => void)[] = [];
const context = (canvas: HTMLCanvasElement) =>
    canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;

function marks(el: HTMLElement) {
    const out: Mark[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        const style = getComputedStyle(node.parentElement ?? el);
        const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const probe = context(document.createElement("canvas"));
        probe.font = font;
        const ascent = probe.measureText("Hg").fontBoundingBoxAscent;
        for (let i = 0; i < node.length;) {
            const range = document.createRange();
            const ch = String.fromCodePoint(node.data.codePointAt(i) ?? 32);
            range.setStart(node, i);
            range.setEnd(node, (i += ch.length));
            if (ch.trim())
                out.push([
                    range.getBoundingClientRect(),
                    (g, box) => {
                        g.font = font;
                        g.fillStyle = style.color;
                        g.fillText(ch, box.left, box.top + ascent);
                    },
                ]);
        }
    }
    for (const part of el.querySelectorAll<HTMLElement>("img, .score"))
        out.push([
            part.getBoundingClientRect(),
            (g, box) => {
                if (part instanceof HTMLImageElement)
                    return g.drawImage(part, box.x, box.y, box.width, box.height);
                g.fillStyle = getComputedStyle(el).color;
                g.fillRect(box.x, box.y, box.width, box.height);
            },
        ]);
    return out.filter(([box]) => box.width);
}

function glyphs(
    data: Uint8ClampedArray,
    stride: number,
    cols: number,
    rows: number,
    cw: number,
    cell: number,
) {
    const cells: [number, number, string, string][] = [];
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
            const ink = [0, 0, 0, 0];
            for (let i = 0; i < sx * sy; i++) {
                const at = ((r * sy + Math.floor(i / sx)) * stride + c * sx + (i % sx)) * 4;
                for (let k = 0; k < 4; k++)
                    ink[k] =
                        (ink[k] ?? 0) + (data[at + k] ?? 0) * (k < 3 ? (data[at + 3] ?? 0) : 1);
            }
            const [red, green, blue, a] = ink as [number, number, number, number];
            const ch = shade(a / (sx * sy * 255));
            if (ch !== " ")
                cells.push([
                    (c + 0.5) * cw,
                    (r + 0.5) * cell,
                    ch,
                    `rgb(${red / a} ${green / a} ${blue / a})`,
                ]);
        }
    return cells;
}

function intro(
    count: number,
    canvas: HTMLCanvasElement,
    draw: (text: (i: number) => string) => void,
    final: (i: number) => string,
) {
    const at = starts(count, reveal - cellMs, 0, () => false);
    const from = performance.now();
    const timer = setInterval(() => {
        const ms = performance.now() - from;
        const done = ms >= reveal || !canvas.isConnected;
        draw(done ? final : (i) => cellText(final(i), (ms - (at[i] ?? 0)) / cellMs, noise));
        if (done) clearInterval(timer);
    }, frameMs);
}

const label = (nodes: ChildNode[]) =>
    nodes
        .map((node) => node.textContent)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

function paint(el: HTMLElement) {
    const first = !("painted" in el.dataset);
    el.dataset.painted = "";
    const kind = ASCII_ART[el.matches(".logo") ? "logo" : "type"];
    const source = sources.get(el) ?? [...el.childNodes];
    sources.set(el, source);
    el.replaceChildren(...source);
    const found = marks(el);
    const boxes = found.map(([box]) => box);
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    const cell = Math.min(kind.max, Math.max(kind.min, size / kind.divisor));
    const cw = cell * ASCII_ART.charAspect;
    const left = Math.min(...boxes.map((b) => b.left)) - size * ASCII_ART.pad;
    const top = Math.min(...boxes.map((b) => b.top)) - size * ASCII_ART.pad;
    const cols = Math.ceil((Math.max(...boxes.map((b) => b.right)) - left) / cw + 1);
    const rows = Math.ceil((Math.max(...boxes.map((b) => b.bottom)) - top) / cell + 1);
    if (!found.length) return;
    const raster = document.createElement("canvas");
    raster.width = cols * sx;
    raster.height = rows * sy;
    const g = context(raster);
    g.setTransform(sx / cw, 0, 0, sy / cell, (-left * sx) / cw, (-top * sy) / cell);
    found.forEach(([box, draw]) => draw(g, box));
    const data = g.getImageData(0, 0, raster.width, raster.height).data;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(cols * cw * devicePixelRatio);
    canvas.height = Math.ceil(rows * cell * devicePixelRatio);
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", label(source));
    const own = el.getBoundingClientRect();
    const x = left - own.left - el.clientLeft - parseFloat(style.paddingLeft);
    const y = top - own.top - el.clientTop - parseFloat(style.paddingTop);
    const w = own.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const h = own.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    canvas.style.cssText = `display:inline-block;vertical-align:top;width:${cols * cw}px;height:${rows * cell}px;margin:${y}px ${w - x - cols * cw}px ${h - y - rows * cell}px ${x}px`;
    const out = context(canvas);
    out.scale(devicePixelRatio, devicePixelRatio);
    out.font = `${ASCII_ART.weight} ${cell * kind.fontScale}px ${ASCII_ART.font}`;
    out.textAlign = "center";
    out.textBaseline = "middle";
    out.lineWidth = cell * kind.stroke;
    const cells = glyphs(data, raster.width, cols, rows, cw, cell);
    const draw = (text: (i: number) => string) => {
        out.clearRect(0, 0, cols * cw, rows * cell);
        cells.forEach(([gx, gy, , colour], i) => {
            out.fillStyle = out.strokeStyle = colour;
            out.fillText(text(i), gx, gy);
            out.strokeText(text(i), gx, gy);
        });
    };
    const final = (i: number) => cells[i]?.[2] ?? " ";
    if (first && !calm) {
        draw(() => " ");
        intros.push(() => intro(cells.length, canvas, draw, final));
    } else draw(final);
    el.replaceChildren(canvas);
}

let queued = 0;
let [ready, settled] = [false, false];
let dissolve = () => {};
const targets = [...document.querySelectorAll<HTMLElement>(ASCII_ART.selector)];
const main = document.querySelector<HTMLElement>("main");
const settle = () => {
    settled = true;
    clearTimeout(wait);
    if (main) main.style.visibility = "";
    intros.forEach((play) => play());
    dissolve();
};
const paintAll = () => {
    cancelAnimationFrame(queued);
    if (ready)
        queued = requestAnimationFrame(() => {
            targets.forEach(paint);
            if (!settled) settle();
        });
};
const open = () => {
    ready = true;
    paintAll();
};
const resize = new ResizeObserver(paintAll);
targets.forEach((el) => resize.observe(el));
document.querySelectorAll(".logo img").forEach((img) => img.addEventListener("load", paintAll));
document.fonts.ready.then(open);
setTimeout(open, maxMs);

const logo = new Image();
logo.src = BRAND.logoOnDark;
const wait = setTimeout(async () => {
    await logo.decode().catch(() => {});
    if (settled || !main) return;
    main.style.visibility = "hidden";
    const canvas = document.createElement("canvas");
    canvas.className = "page-loader";
    canvas.ariaHidden = "true";
    canvas.style.top = `${Math.max(0, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0)}px`;
    const board = createBoard(
        canvas,
        logo,
        { ...ASCII.loader, weight: ASCII_ART.weight, family: ASCII_ART.font },
        { paper: BRAND.night, field: true },
    );
    const cells = board.lay(1);
    const light = new Uint8ClampedArray(cells * 4).fill(255);
    main.insertAdjacentElement("beforebegin", canvas);
    let from = 0;
    let at: number[] = [];
    const timer = setInterval(() => {
        const ms = from ? performance.now() - from : -1;
        if (ms >= ASCII.loader.revealMs) {
            clearInterval(timer);
            canvas.remove();
        } else if (from)
            at.forEach((start, i) => board.morph(i, (ms - start) / ASCII.loader.cellMs, light));
        else
            for (let n = cells * shimmer; n > 0; n--) board.rest(Math.floor(Math.random() * cells));
    }, frameMs);
    if (calm) clearInterval(timer);
    dissolve = () => {
        if (calm) return canvas.remove();
        at = starts(
            cells,
            ASCII.loader.revealMs - ASCII.loader.cellMs,
            spread,
            (i) => board.alpha(i) > ASCII.loader.ink[0],
        );
        from = performance.now();
    };
}, showAfterMs);

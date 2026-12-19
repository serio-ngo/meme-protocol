import { cellText, pickOf, starts } from "../ascii/board.ts";
import { ASCII, ASCII_ART } from "../lib/config.ts";
import { shade } from "./ascii-art.ts";

type Mark = [DOMRect, (g: CanvasRenderingContext2D, box: DOMRect) => void];
const [sx, sy] = ASCII_ART.sample;
const sources = new WeakMap<HTMLElement, ChildNode[]>();
const { frameMs, noise } = ASCII.loader;
const { maxMs } = ASCII_ART.page;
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
                        g.fillText(
                            style.textTransform === "uppercase" ? ch.toUpperCase() : ch,
                            box.left,
                            box.top + ascent,
                        );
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
    leave?: () => void,
) {
    const at = starts(count, reveal - cellMs, 0, () => false);
    const from = performance.now();
    const timer = setInterval(() => {
        const ms = performance.now() - from;
        const done = ms >= reveal || !canvas.isConnected;
        draw(
            done ? final : (i) => cellText(final(i), (ms - (at[i] ?? 0)) / cellMs, noise, !!leave),
        );
        if (done) clearInterval(timer);
        if (done) leave?.();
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
    delete el.dataset.skeleton;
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
const targets = [...document.querySelectorAll<HTMLElement>(ASCII_ART.selector)];
const compose = document.querySelector<HTMLElement>(".compose");
const unskeleton = (el = compose) => {
    el?.querySelectorAll(":scope > canvas[aria-hidden]").forEach((c) => c.remove());
    delete el?.dataset.skeleton;
};
function skeleton(host: HTMLElement, kind: "text" | "block") {
    sources.set(host, [...host.childNodes]);
    const [cw, ch] = ASCII.loader.cell;
    const own = host.getBoundingClientRect();
    const ink = getComputedStyle(host).color;
    const lines = [...host.querySelectorAll(".line")];
    host.dataset.skeleton = kind;
    for (const part of lines.length ? lines : [host]) {
        const box = part.getBoundingClientRect();
        const canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText = `position:absolute;pointer-events:none;left:${box.left - own.left - host.clientLeft}px;top:${box.top - own.top - host.clientTop}px;width:${box.width}px;height:${box.height}px`;
        canvas.width = box.width * devicePixelRatio;
        canvas.height = box.height * devicePixelRatio;
        const g = context(canvas);
        g.scale(devicePixelRatio, devicePixelRatio);
        g.font = `${ASCII_ART.weight} ${ch * ASCII.loader.font}px ${ASCII_ART.font}`;
        g.fillStyle = ink;
        const cols = Math.ceil(box.width / cw);
        const count = Math.max(1, Math.round(box.height / ch)) * cols;
        const final = () => pickOf(noise);
        const draw = (text: (i: number) => string) => {
            g.clearRect(0, 0, box.width, box.height);
            for (let i = 0; i < count; i++)
                g.fillText(text(i), (i % cols) * cw, (Math.floor(i / cols) + 1) * ch);
        };
        draw(final);
        if (kind === "block" && !calm)
            intros.push(() => intro(count, canvas, draw, final, () => unskeleton(host)));
        host.appendChild(canvas);
    }
}
const settle = () => {
    settled = true;
    if (calm) unskeleton();
    intros.forEach((play) => play());
};
const paintAll = () => {
    cancelAnimationFrame(queued);
    if (ready)
        queued = requestAnimationFrame(() => {
            try {
                targets.forEach(paint);
            } finally {
                if (!settled) settle();
            }
        });
};
const open = () => {
    ready = true;
    paintAll();
};
const resize = new ResizeObserver(paintAll);
targets.forEach((el) => resize.observe(el));
document.querySelectorAll(".logo img").forEach((img) => img.addEventListener("load", paintAll));
targets.forEach((el) => skeleton(el, "text"));
if (compose) skeleton(compose, "block");
compose?.addEventListener("focusin", () => unskeleton());
document.fonts.ready.then(open);
setTimeout(() => !ready && open(), maxMs);

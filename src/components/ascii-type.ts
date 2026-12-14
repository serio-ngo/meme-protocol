import { ASCII_ART } from "../lib/config.ts";
import { shade } from "./ascii-art.ts";

type Mark = [DOMRect, (g: CanvasRenderingContext2D, box: DOMRect) => void];
const [sx, sy] = ASCII_ART.sample;
const sources = new WeakMap<HTMLElement, ChildNode[]>();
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

function paint(el: HTMLElement) {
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
    canvas.setAttribute("aria-label", el.innerText.trim());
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
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
            const ink = [0, 0, 0, 0];
            for (let i = 0; i < sx * sy; i++) {
                const at = ((r * sy + Math.floor(i / sx)) * raster.width + c * sx + (i % sx)) * 4;
                for (let k = 0; k < 4; k++)
                    ink[k] =
                        (ink[k] ?? 0) + (data[at + k] ?? 0) * (k < 3 ? (data[at + 3] ?? 0) : 1);
            }
            const [red, green, blue, a] = ink as [number, number, number, number];
            const ch = shade(a / (sx * sy * 255));
            out.fillStyle = out.strokeStyle = `rgb(${red / a} ${green / a} ${blue / a})`;
            if (ch !== " ") out.fillText(ch, (c + 0.5) * cw, (r + 0.5) * cell);
            if (ch !== " ") out.strokeText(ch, (c + 0.5) * cw, (r + 0.5) * cell);
        }
    el.replaceChildren(canvas);
}

let queued = 0;
const targets = [...document.querySelectorAll<HTMLElement>(ASCII_ART.selector)];
const paintAll = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => targets.forEach(paint));
};
const resize = new ResizeObserver(paintAll);
targets.forEach((el) => resize.observe(el));
document.querySelectorAll(".logo img").forEach((img) => img.addEventListener("load", paintAll));
document.fonts.ready.then(paintAll);

import { ASCII_ART } from "../lib/config.ts";
import { shade } from "./ascii-art.ts";

type Mark = { draw: (g: CanvasRenderingContext2D) => void; box: DOMRect };
const [sx, sy] = ASCII_ART.sample;
const context = (canvas: HTMLCanvasElement) =>
    canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;

function letters(node: Text, out: Mark[]) {
    const parent = node.parentElement;
    if (!parent || parent.closest("svg, .score")) return;
    const style = getComputedStyle(parent);
    const probe = context(document.createElement("canvas"));
    probe.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const { font } = probe;
    const ascent = probe.measureText("Hg").fontBoundingBoxAscent;
    for (let i = 0; i < node.length;) {
        const ch = String.fromCodePoint(node.data.codePointAt(i) ?? 32);
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, (i += ch.length));
        const box = range.getBoundingClientRect();
        if (ch.trim() && box.width)
            out.push({
                box,
                draw: (g) => {
                    g.font = font;
                    g.fillStyle = style.color;
                    g.fillText(ch, box.left, box.top + ascent);
                },
            });
    }
}

function marks(el: HTMLElement) {
    const out: Mark[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) letters(walker.currentNode as Text, out);
    for (const part of el.querySelectorAll<HTMLElement>("img, .score")) {
        const box = part.getBoundingClientRect();
        if (box.width && !(part instanceof HTMLImageElement && !part.complete))
            out.push({
                box,
                draw: (g) => {
                    if (part instanceof HTMLImageElement)
                        return g.drawImage(part, box.left, box.top, box.width, box.height);
                    g.fillStyle = getComputedStyle(part.parentElement ?? part).color;
                    g.fillRect(box.left, box.top, box.width, box.height);
                },
            });
    }
    return out;
}

function sample(
    found: Mark[],
    left: number,
    top: number,
    cols: number,
    rows: number,
    cell: number,
) {
    const raster = document.createElement("canvas");
    raster.width = cols * sx;
    raster.height = rows * sy;
    const g = context(raster);
    const cw = cell * ASCII_ART.charAspect;
    g.setTransform(sx / cw, 0, 0, sy / cell, (-left * sx) / cw, (-top * sy) / cell);
    found.forEach((m) => m.draw(g));
    const data = g.getImageData(0, 0, raster.width, raster.height).data;
    return (c: number, r: number) => {
        let a = 0;
        let red = 0;
        let green = 0;
        let blue = 0;
        for (let y = 0; y < sy; y++)
            for (let x = 0; x < sx; x++) {
                const i = ((r * sy + y) * raster.width + c * sx + x) * 4;
                const alpha = data[i + 3] ?? 0;
                a += alpha;
                red += (data[i] ?? 0) * alpha;
                green += (data[i + 1] ?? 0) * alpha;
                blue += (data[i + 2] ?? 0) * alpha;
            }
        return {
            ch: shade(a / (sx * sy * 255)),
            colour: `rgb(${red / a} ${green / a} ${blue / a})`,
        };
    };
}

function paint(el: HTMLElement) {
    const kind = ASCII_ART[el.dataset.ascii === "logo" ? "logo" : "type"];
    const canvas =
        el.querySelector<HTMLCanvasElement>(":scope > canvas.ascii-type") ??
        el.appendChild(
            Object.assign(document.createElement("canvas"), { className: "ascii-type" }),
        );
    canvas.setAttribute("aria-hidden", "true");
    const found = marks(el);
    if (!found.length) {
        canvas.width = 0;
        return delete el.dataset.painted;
    }
    const size = parseFloat(getComputedStyle(el).fontSize);
    const pad = size * ASCII_ART.pad;
    const left = Math.min(...found.map((m) => m.box.left)) - pad;
    const top = Math.min(...found.map((m) => m.box.top)) - pad;
    const cell = Math.min(kind.max, Math.max(kind.min, size / kind.divisor));
    const cw = cell * ASCII_ART.charAspect;
    const cols = Math.ceil((Math.max(...found.map((m) => m.box.right)) + pad - left) / cw);
    const rows = Math.ceil((Math.max(...found.map((m) => m.box.bottom)) + pad - top) / cell);
    const at = sample(found, left, top, cols, rows, cell);
    const own = el.getBoundingClientRect();
    const ratio = devicePixelRatio || 1;
    Object.assign(canvas.style, {
        left: `${left - own.left - el.clientLeft}px`,
        top: `${top - own.top - el.clientTop}px`,
        width: `${cols * cw}px`,
        height: `${rows * cell}px`,
    });
    canvas.width = Math.ceil(cols * cw * ratio);
    canvas.height = Math.ceil(rows * cell * ratio);
    const out = context(canvas);
    out.scale(ratio, ratio);
    out.font = `${ASCII_ART.weight} ${cell * kind.fontScale}px ${ASCII_ART.font}`;
    out.textAlign = "center";
    out.textBaseline = "middle";
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
            const { ch, colour } = at(c, r);
            if (ch === " ") continue;
            out.fillStyle = colour;
            out.fillText(ch, (c + 0.5) * cw, (r + 0.5) * cell);
        }
    el.dataset.painted = "";
}

let queued = 0;
const paintAll = () => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() =>
        document.querySelectorAll<HTMLElement>("[data-ascii]").forEach(paint),
    );
};
const resize = new ResizeObserver(paintAll);
const toggles = new MutationObserver(paintAll);
document.querySelectorAll<HTMLElement>("[data-ascii]").forEach((el) => {
    resize.observe(el);
    toggles.observe(el, { attributes: true, attributeFilter: ["aria-pressed", "disabled"] });
});
document.fonts.ready.then(paintAll);
document
    .querySelectorAll("[data-ascii] img")
    .forEach((img) => img.addEventListener("load", paintAll));

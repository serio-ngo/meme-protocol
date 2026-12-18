export const pickOf = (text: string) => text[Math.floor(Math.random() * text.length)] ?? " ";

export const starts = (count: number, span: number, spread: number, late: (i: number) => boolean) =>
    Array.from(
        { length: count },
        (_, i) => span * (Math.random() * (1 - spread) + (late(i) ? spread : 0)),
    );

export const cellText = (final: string, k: number, noise: string, leaving = false) => {
    const [before, after] = leaving ? [final, " "] : [" ", final];
    return k < 0 ? before : k < 1 ? pickOf(noise) : after;
};

const rgb = (from: Uint8ClampedArray, i: number, k = 1) =>
    `rgb(${[0, 1, 2].map((c) => Math.round((from[i * 4 + c] ?? 0) * k)).join(" ")})`;

type Look = {
    cols: number;
    cell: readonly number[];
    font: number;
    width: number;
    ramp: string;
    noise: string;
    solid: string;
    dim: string;
    fade: number;
    shimmer: number;
    ink: readonly number[];
    weight: number;
    family: string;
};

export function createBoard(
    canvas: HTMLCanvasElement,
    logo: HTMLImageElement,
    look: Look,
    { paper, field }: { paper: string | null; field: boolean },
) {
    const { cols, font, width, ramp, noise, solid, dim, fade, shimmer } = look;
    const [cw = 1, ch = 1] = look.cell;
    const [least = 0, full = 1] = look.ink;
    const context = canvas.getContext("2d");
    let mask: Uint8ClampedArray = new Uint8ClampedArray();
    const sample = (image: HTMLImageElement, w: number, h: number, box = [0, 0, w, h]) => {
        const sheet = Object.assign(canvas.ownerDocument.createElement("canvas"), {
            width: w,
            height: h,
        }).getContext("2d");
        if (!sheet) return new Uint8ClampedArray(w * h * 4);
        sheet.imageSmoothingQuality = "high";
        const [x = 0, y = 0, dw = w, dh = h] = box;
        if (image.naturalWidth) sheet.drawImage(image, x, y, dw, dh);
        return sheet.getImageData(0, 0, w, h).data;
    };
    const wipe = (i: number) =>
        context?.clearRect((i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    const put = (i: number, text: string, ink: string, back = paper) => {
        if (!context) return;
        const [x, y] = [(i % cols) * cw, Math.floor(i / cols) * ch];
        if (back) {
            context.fillStyle = back;
            context.fillRect(x, y, cw, ch);
        } else wipe(i);
        context.fillStyle = ink;
        context.fillText(text, x + cw / 2, y + ch / 2);
    };
    const alpha = (i: number) => (mask[i * 4 + 3] ?? 0) / 255;
    const rest = (i: number) => {
        const ink = alpha(i);
        if (ink < least) return field ? put(i, pickOf(noise), dim) : wipe(i);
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
        context.font = `${look.weight} ${ch * font}px ${look.family}`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        const shape = logo.naturalHeight / logo.naturalWidth || 1;
        const w = cols * width * Math.min(1, ratio / shape);
        const h = (w * shape * cw) / ch;
        mask = sample(logo, cols, rows, [(cols - w) / 2, (rows - h) / 2, w, h]);
        for (let i = 0; i < cols * rows; i++) rest(i);
        return cols * rows;
    };
    const morph = (i: number, k: number, goal = mask) => {
        if (k < 0) return Math.random() < shimmer && rest(i);
        if (k >= 1 || (!field && alpha(i) < least)) return wipe(i);
        put(i, pickOf(noise), rgb(goal, i), paper && rgb(goal, i, k * fade));
    };
    return { rest, lay, morph, alpha, sample };
}

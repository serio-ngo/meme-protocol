import { CAPTION_STYLE, CONFIG } from "../lib/config.ts";

export function drawCaption(
    context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    caption: string,
    w: number,
    h: number,
    lang: string,
    lift = 0,
) {
    const text = caption.toLocaleUpperCase(lang);
    const draw = CONFIG.CAPTION_DRAW;
    const max = w * draw.width;
    let size = Math.min(w * draw.size, h / (2 * draw.line + 1));
    let lines: string[] = [];
    for (; size > draw.minPx; size *= draw.shrink) {
        context.font = `900 ${size}px ${CAPTION_STYLE.font}`;
        const fit = (word: string) =>
            context.measureText(word).width <= max
                ? [word]
                : [...word].reduce<string[]>((out, ch) => {
                      const next = `${out.at(-1) ?? ""}${ch}`;
                      if (out.length && context.measureText(next).width <= max)
                          out[out.length - 1] = next;
                      else out.push(ch);
                      return out;
                  }, []);
        lines = text.split("\n").flatMap((part) =>
            part
                .split(/\s+/)
                .flatMap(fit)
                .reduce<string[]>((out, word) => {
                    const line = out.length ? `${out.at(-1)} ${word}` : word;
                    if (out.length && context.measureText(line).width > max) out.push(word);
                    else out[Math.max(0, out.length - 1)] = line;
                    return out;
                }, []),
        );
        if (lines.length <= 2 && lines.every((l) => context.measureText(l).width <= max)) break;
    }
    context.textAlign = "center";
    context.textBaseline = "bottom";
    context.lineJoin = "round";
    context.lineWidth = size * draw.stroke;
    context.strokeStyle = CAPTION_STYLE.stroke;
    context.fillStyle = CAPTION_STYLE.fill;
    lines.forEach((line, i) => {
        const y = h * draw.base - lift - (lines.length - 1 - i) * size * draw.line;
        context.strokeText(line, w / 2, y);
        context.fillText(line, w / 2, y);
    });
}

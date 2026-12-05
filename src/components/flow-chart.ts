import {
    ArcElement,
    BarController,
    BarElement,
    CategoryScale,
    Chart,
    DoughnutController,
    LinearScale,
    type Plugin,
} from "chart.js";
import { CONFIG } from "../lib/config.ts";
import type { FlowCopy } from "../lib/translations.ts";
import { $, statText, type Stats } from "./flow-browser.ts";

Chart.register(
    ArcElement,
    BarController,
    BarElement,
    CategoryScale,
    DoughnutController,
    LinearScale,
);

export function draw(data: Stats, labels: FlowCopy, language: string) {
    const answers = Object.keys(data.answers) as (typeof CONFIG.ATYPICAL)[number][];
    const css = getComputedStyle(document.documentElement);
    const INK = css.getPropertyValue("--ink");
    const INK_2 = css.getPropertyValue("--ink-2");
    const SURFACE = css.getPropertyValue("--surface");
    const LINE = css.getPropertyValue("--line");
    const names = answers.map((a) => labels[a]);
    const colors: string[] = JSON.parse(document.getElementById("charts")?.dataset.colors ?? "[]");
    const font = getComputedStyle(document.body).fontFamily;
    const animation = matchMedia("(prefers-reduced-motion: reduce)").matches ? false : undefined;
    const canvasFont = (size: number, bold: boolean) => `${bold ? 800 : 400} ${size}px ${font}`;
    const text = (
        ctx: CanvasRenderingContext2D,
        value: string,
        x: number,
        y: number,
        size: number,
        bold: boolean,
        color: string,
    ) => {
        ctx.font = canvasFont(size, bold);
        ctx.fillStyle = color;
        ctx.fillText(value, x, y);
    };
    const shares = answers.map((a) => data.answers[a] ?? null);
    const empty = shares.every((v) => v === null);
    const percentages = shares.map((share) => statText(share, language, true));
    const labelOrder = shares.map((_, i) => i).sort((a, b) => (shares[b] ?? 0) - (shares[a] ?? 0));
    const fallback = $("chart-fallback-labels");
    const labelLines = [
        { offset: -CONFIG.CHART.lineGap, size: CONFIG.CHART.label, bold: false, color: INK_2 },
        { offset: CONFIG.CHART.lineGap, size: CONFIG.CHART.value, bold: true, color: INK },
    ];
    const placed: {
        index: number;
        x: number;
        y: number;
        align: CanvasTextAlign;
        bounds: { left: number; right: number; top: number; bottom: number };
    }[] = [];

    const ringLabels: Plugin<"doughnut"> = {
        id: "ring-labels",
        afterUpdate(chart) {
            const { ctx } = chart;
            const arcs = chart.getDatasetMeta(0).data as ArcElement[];
            placed.length = 0;
            ctx.save();
            ctx.textBaseline = "middle";
            for (const index of labelOrder) {
                if ((shares[index] ?? 0) <= 0) continue;
                const { x, y, startAngle, endAngle, outerRadius } = arcs[index]!.getProps(
                    ["x", "y", "startAngle", "endAngle", "outerRadius"],
                    true,
                );
                if (x == null || y == null) continue;
                const angle = (startAngle + endAngle) / 2;
                const radius = outerRadius + CONFIG.CHART.ringGap;
                const horizontal = Math.cos(angle);
                const labelX = x + horizontal * radius;
                const labelY = y + Math.sin(angle) * radius;
                const align =
                    Math.abs(horizontal) < 0.3 ? "center" : horizontal > 0 ? "left" : "right";
                ctx.textAlign = align;
                const values = [names[index]!, percentages[index]!];
                const bounds = {
                    left: Infinity,
                    right: -Infinity,
                    top: Infinity,
                    bottom: -Infinity,
                };
                labelLines.forEach(({ offset, size, bold }, i) => {
                    ctx.font = canvasFont(size, bold);
                    const metrics = ctx.measureText(values[i]!);
                    bounds.left = Math.min(bounds.left, labelX - metrics.actualBoundingBoxLeft);
                    bounds.right = Math.max(bounds.right, labelX + metrics.actualBoundingBoxRight);
                    bounds.top = Math.min(
                        bounds.top,
                        labelY + offset - metrics.actualBoundingBoxAscent,
                    );
                    bounds.bottom = Math.max(
                        bounds.bottom,
                        labelY + offset + metrics.actualBoundingBoxDescent,
                    );
                });
                if (
                    bounds.left < 0 ||
                    bounds.right > chart.width ||
                    bounds.top < 0 ||
                    bounds.bottom > chart.height ||
                    placed.some(
                        ({ bounds: other }) =>
                            bounds.left < other.right &&
                            bounds.right > other.left &&
                            bounds.top < other.bottom &&
                            bounds.bottom > other.top,
                    )
                )
                    continue;
                placed.push({ index, x: labelX, y: labelY, align, bounds });
            }
            ctx.restore();
            fallback.replaceChildren(
                ...shares.flatMap((share, index) => {
                    if (share == null || placed.some((label) => label.index === index)) return [];
                    const label = document.createElement("span");
                    label.textContent = `${names[index]} ${percentages[index]}`;
                    if (share > 0) label.style.setProperty("--slice-color", colors[index]!);
                    return [label];
                }),
            );
        },
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const arcs = chart.getDatasetMeta(0).data as ArcElement[];
            ctx.save();
            ctx.textBaseline = "middle";
            const middle = arcs[0]?.getProps(["x", "y"]);
            if (middle?.x != null && middle.y != null) {
                ctx.textAlign = "center";
                text(
                    ctx,
                    statText(data.votes, language, false),
                    middle.x,
                    middle.y - CONFIG.CHART.lineGap,
                    CONFIG.CHART.votes,
                    true,
                    INK,
                );
                text(
                    ctx,
                    labels.votes,
                    middle.x,
                    middle.y + CONFIG.CHART.ringGap,
                    CONFIG.CHART.label,
                    false,
                    INK_2,
                );
            }
            if (arcs.every((arc) => arc.endAngle === arc.getProps(["endAngle"], true).endAngle))
                for (const { index, x, y, align } of placed) {
                    ctx.textAlign = align;
                    const values = [names[index]!, percentages[index]!];
                    labelLines.forEach(({ offset, size, bold, color }, i) =>
                        text(ctx, values[i]!, x, y + offset, size, bold, color),
                    );
                }
            ctx.restore();
        },
    };
    const barLabels: Plugin<"bar"> = {
        id: "bar-labels",
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            ctx.save();
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            chart.getDatasetMeta(0).data.forEach((bar, i) => {
                const { x, y } = bar.getProps(["x", "y"]) as { x: number; y: number };
                const value = data.differentBy[answers[i] ?? ""] ?? null;
                text(
                    ctx,
                    statText(value, language, true),
                    x,
                    y - CONFIG.CHART.lineGap,
                    CONFIG.CHART.bar,
                    true,
                    INK,
                );
            });
            ctx.restore();
        },
    };

    const answersCanvas = document.getElementById("chart-answers") as HTMLCanvasElement;
    const differentCanvas = document.getElementById("chart-different") as HTMLCanvasElement;
    Chart.getChart(answersCanvas)?.destroy();
    Chart.getChart(differentCanvas)?.destroy();
    new Chart(answersCanvas, {
        type: "doughnut",
        data: {
            labels: names,
            datasets: [
                {
                    data: empty ? [1] : shares.map((v) => v ?? 0),
                    backgroundColor: empty ? [SURFACE] : colors,
                    borderWidth: 0,
                },
            ],
        },
        options: {
            animation,
            cutout: CONFIG.CHART.cutout,
            maintainAspectRatio: false,
            events: [],
            layout: { padding: CONFIG.CHART.padding },
        },
        plugins: [ringLabels],
    });
    new Chart(differentCanvas, {
        type: "bar",
        data: {
            labels: names,
            datasets: [
                {
                    data: answers.map((a) => data.differentBy[a] ?? 0),
                    backgroundColor: colors,
                    borderRadius: 4,
                    maxBarThickness: CONFIG.CHART.barMax,
                },
            ],
        },
        options: {
            animation,
            maintainAspectRatio: false,
            events: [],
            layout: { padding: { top: CONFIG.CHART.barTop } },
            scales: {
                y: { display: false, min: 0, max: 100 },
                x: {
                    grid: { display: false },
                    border: { color: LINE },
                    ticks: { color: INK_2, font: { family: font, size: CONFIG.CHART.tick } },
                },
            },
        },
        plugins: [barLabels],
    });
}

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
    const text = (
        ctx: CanvasRenderingContext2D,
        value: string,
        x: number,
        y: number,
        size: number,
        bold: boolean,
        color: string,
    ) => {
        ctx.font = `${bold ? 800 : 400} ${size}px ${font}`;
        ctx.fillStyle = color;
        ctx.fillText(value, x, y);
    };
    const shares = answers.map((a) => data.answers[a] ?? null);
    const empty = shares.every((v) => v === null);
    $("chart-zero-shares").replaceChildren(
        ...answers.flatMap((answer) => {
            if (data.answers[answer] !== 0) return [];
            const label = document.createElement("span");
            label.textContent = `${labels[answer]} ${statText(0, language, true)}`;
            return [label];
        }),
    );

    const ringLabels: Plugin<"doughnut"> = {
        id: "ring-labels",
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const arcs = chart.getDatasetMeta(0).data;
            ctx.save();
            ctx.textBaseline = "middle";
            const middle = arcs[0]?.getProps(["x", "y"]) as { x: number; y: number } | undefined;
            if (middle) {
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
            if (!empty)
                arcs.forEach((arc, i) => {
                    const share = shares[i];
                    if (share == null || share <= 0) return;
                    const { x, y, startAngle, endAngle, outerRadius } = arc.getProps([
                        "x",
                        "y",
                        "startAngle",
                        "endAngle",
                        "outerRadius",
                    ]) as Record<string, number>;
                    const angle = ((startAngle ?? 0) + (endAngle ?? 0)) / 2;
                    const r = (outerRadius ?? 0) + CONFIG.CHART.ringGap;
                    const lx = (x ?? 0) + Math.cos(angle) * r;
                    const ly = (y ?? 0) + Math.sin(angle) * r;
                    ctx.textAlign =
                        Math.abs(Math.cos(angle)) < 0.3
                            ? "center"
                            : Math.cos(angle) > 0
                              ? "left"
                              : "right";
                    text(
                        ctx,
                        names[i] ?? "",
                        lx,
                        ly - CONFIG.CHART.lineGap,
                        CONFIG.CHART.label,
                        false,
                        INK_2,
                    );
                    text(
                        ctx,
                        statText(share, language, true),
                        lx,
                        ly + CONFIG.CHART.lineGap,
                        CONFIG.CHART.value,
                        true,
                        INK,
                    );
                });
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

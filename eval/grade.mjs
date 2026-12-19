import { model } from "./provider.mjs";

export default async (output, context) => {
    const { data, status } = await model({ kind: "grade", rubric: context.vars.rubric, output });
    if (status !== 200) return { pass: false, score: 0, reason: `grader HTTP ${status}` };
    try {
        const { pass, score, reason } = JSON.parse(
            data.content.find((p) => p.type === "text")?.text ?? "",
        );
        return { pass: pass === true, score: Number(score) || 0, reason: String(reason) };
    } catch {
        return { pass: false, score: 0, reason: "grader answered no JSON" };
    }
};

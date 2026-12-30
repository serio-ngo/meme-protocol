import { answered, model } from "./provider.mjs";

export default async (output, context) => {
    const { memes } = JSON.parse(output);
    const { data, status } = await model({
        kind: "grade",
        rubric: context.vars.rubric,
        output: JSON.stringify(memes),
    });
    const marks = status === 200 && answered(data);
    if (!marks) return { pass: false, score: 0, reason: `grader HTTP ${status} without marks` };
    const namedScores = {
        choice: Number(marks.choice.pass),
        caption: Number(marks.caption.pass),
    };
    const score = (namedScores.choice + namedScores.caption) / 2;
    return {
        pass: score === 1,
        score,
        namedScores,
        reason: `choice: ${marks.choice.reason} | caption: ${marks.caption.reason}`,
    };
};

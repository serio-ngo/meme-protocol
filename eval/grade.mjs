import { CONFIG, SERVER, SETS } from "../src/lib/config.ts";
import { answered, model } from "./provider.mjs";

const share = (faults) =>
    1 - new Set(faults.map((f) => f.meme)).size / (SETS.length * CONFIG.OPTIONS);

export default async (output, context) => {
    const { memes } = JSON.parse(output);
    const { data, status } = await model({
        kind: "grade",
        rubric: context.vars.rubric,
        output: JSON.stringify(memes),
    });
    const faults = status === 200 && answered(data);
    if (!faults) return { pass: false, score: 0, reason: `grader HTTP ${status} without marks` };
    const namedScores = { choice: share(faults.choice), caption: share(faults.caption) };
    const score = Math.min(...Object.values(namedScores));
    return {
        pass: score >= SERVER.GRADE.minShare,
        score,
        namedScores,
        reason: Object.keys(namedScores)
            .map(
                (k) =>
                    `${k}: ${faults[k].map((f) => `${f.meme}: ${f.reason}`).join("; ") || "all fit"}`,
            )
            .join(" | "),
    };
};

import { caseOf, score } from "./provider.mjs";

export default (output, context) => {
    const { choice, caption } = score(caseOf(context.vars.id), output);
    const pass = !choice.length && caption.length <= 1;
    return {
        pass,
        score: Number(pass),
        reason: [...choice, ...caption].join("; ") || "valid",
    };
};

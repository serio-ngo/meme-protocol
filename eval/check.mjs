import { caseOf, score } from "./provider.mjs";

export default (output, context) => {
    const errors = score(caseOf(context.vars.id), output);
    return {
        pass: errors.length === 0,
        score: errors.length ? 0 : 1,
        reason: errors.join("; ") || "valid",
    };
};

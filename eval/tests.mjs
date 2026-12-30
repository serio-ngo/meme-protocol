import { CONFIG, LANGUAGE_NAMES, PICKS } from "../src/lib/config.ts";
import { rubric } from "../src/lib/prompt.ts";
import cases from "./cases.json" with { type: "json" };

const describe = (c) =>
    `Message: ${c.text || "none"}\nFeelings 0-100: ${JSON.stringify(c.emotion)}\n${rubric(
        c.want,
        LANGUAGE_NAMES[c.lang],
        PICKS[c.media] > CONFIG.OPTIONS,
    )}`;

export default () =>
    cases.map((c) => ({
        description: c.id,
        vars: { id: c.id, rubric: describe(c) },
        assert: [
            { type: "javascript", value: "file://check.mjs" },
            ...(c.blocked ? [] : [{ type: "javascript", value: "file://grade.mjs" }]),
        ],
    }));

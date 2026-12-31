import { CONFIG, LANGUAGE_NAMES, PICKS } from "../src/lib/config.ts";
import { rubric } from "../src/lib/prompt.ts";
import cases from "./cases.json" with { type: "json" };

export default () =>
    cases.map((c) => ({
        description: c.id,
        vars: {
            id: c.id,
            rubric: rubric(c, LANGUAGE_NAMES[c.lang], PICKS[c.media] > CONFIG.OPTIONS),
        },
        assert: [
            { type: "javascript", value: "file://check.mjs" },
            ...(c.blocked ? [] : [{ type: "javascript", value: "file://grade.mjs" }]),
        ],
    }));

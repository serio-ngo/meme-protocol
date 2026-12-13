import { PICKS, SERVER } from "../src/lib/config.ts";
import cases from "./cases.json" with { type: "json" };

const describe = (c) =>
    [
        c.mode === "reply"
            ? "Mode reply: the person received this message and answers it with the meme."
            : "Mode intent: the person sends this themselves.",
        c.text ? `Message: ${c.text}` : "Message: none",
        c.emotion ? `Feelings 0-100: ${JSON.stringify(c.emotion)}` : "",
        c.blocked
            ? ""
            : `The answer holds three sets of ${PICKS[c.media]} memes each${c.media === "ascii" ? ", each with a caption or none; in ASCII the fifth and sixth memes are joined with another meme of the set into a two-panel meme" : ""}: balanced (the best overall fit), literal (memes whose visible words or scene say the message directly) and abstract (a looser reading of the same act through mood, metaphor or reaction). Judge each set's pick first, then its other memes.`,
    ]
        .filter(Boolean)
        .join("\n");

export default () =>
    cases.map((c) => ({
        description: c.id,
        vars: { id: c.id },
        ...(c.kind === "pick" && { providers: [`haiku-${SERVER.PICK_EFFORT}`] }),
        assert: [
            { type: "javascript", value: "file://check.mjs" },
            ...(c.kind === "pick"
                ? [{ type: "llm-rubric", value: `${describe(c)}\nWanted: ${c.want}` }]
                : []),
        ],
    }));

import { CAPTION_VOICE } from "../src/lib/selection.ts";
import cases from "./cases.json" with { type: "json" };

const describe = (c) =>
    [
        c.mode === "reply"
            ? "Mode reply: the person received this message and answers it with the meme."
            : "Mode intent: the person sends this themselves.",
        c.text ? `Message: ${c.text}` : "Message: none",
        c.emotion ? `Feelings 0-100: ${JSON.stringify(c.emotion)}` : "",
        c.kind === "pick" && !c.blocked
            ? "The answer holds three sets of four memes each: balanced (the best overall fit), literal (memes whose visible words or scene say the message directly) and abstract (a looser reading of the same act through mood, metaphor or reaction). Judge each set's pick first, then its other three memes."
            : "",
        c.kind === "caption" ? `Caption language: ${c.lang}` : "",
        c.kind === "caption" && !c.blocked
            ? `Judge the caption against the selected asset's supplied catalogue description, not unseen pixels or GIF frames. The person chose this meme and the caption step cannot change it: never fail the case for the meme itself; judge whether the caption makes the pair say what the person means. Style: ${CAPTION_VOICE}`
            : "",
    ]
        .filter(Boolean)
        .join("\n");

export default () =>
    cases.map((c) => ({
        description: c.id,
        vars: { id: c.id },
        assert: [
            { type: "javascript", value: "file://check.mjs" },
            { type: "llm-rubric", value: `${describe(c)}\nWanted: ${c.want}` },
        ],
    }));

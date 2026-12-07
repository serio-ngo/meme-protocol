import cases from "./cases.json" with { type: "json" };

const describe = (c) =>
    [
        c.mode === "reply"
            ? "Mode reply: the person received this message and answers it with the meme."
            : "Mode intent: the person sends this themselves.",
        c.text ? `Message: ${c.text}` : "Message: none",
        c.emotion ? `Feelings 0-100: ${JSON.stringify(c.emotion)}` : "",
        c.kind === "caption" ? `Caption language: ${c.lang}` : "",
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

import { SERVER } from "../src/lib/config.ts";
import { model } from "./provider.mjs";

export default class Grader {
    id() {
        return "grader";
    }

    async callApi(prompt) {
        let messages;
        try {
            messages = JSON.parse(prompt);
        } catch {
            messages = [{ role: "user", content: prompt }];
        }
        const { data, cached, status } = await model({
            model: SERVER.GRADER_MODEL,
            max_tokens: 1024,
            system: messages
                .filter((m) => m.role === "system")
                .map((m) => m.content)
                .join("\n"),
            messages: messages.filter((m) => m.role !== "system"),
        });
        if (status !== 200) return { error: `HTTP ${status}: ${JSON.stringify(data)}` };
        return { cached, output: data.content.find((p) => p.type === "text")?.text ?? "" };
    }
}

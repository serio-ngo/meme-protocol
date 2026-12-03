import { CONFIG } from "../src/lib/config.ts";
import { Fallback, request, validPick, type Asset, type Input } from "../src/lib/selection.ts";

type Reply = { status?: string; ids?: unknown };
type Inference = {
    model?: string;
    response?: Reply | string;
    choices?: { message?: { content?: string } }[];
    usage?: { neurons?: number };
};

export async function inferWorkersAi(ai: Ai, input: Input, assets: Asset[], timeout: number) {
    const prompt = request(input, assets);
    const system = (prompt.system as { text: string }[]).map((block) => block.text);
    system.push(
        'Return exactly one JSON object. Set "status" to the uppercase string "OK" for allowed input and put distinct catalogue IDs in "ids". Ordinary conversation, polite boundaries and apologies are allowed. For harmful input return exactly {"status":"BLOCKED","ids":[]}.',
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const data = (await Promise.race([
            ai.run(CONFIG.EVAL.WORKERS_AI_MODEL, {
                messages: [
                    { role: "system", content: system.join("\n\n") },
                    ...(prompt.messages as { role: "user"; content: string }[]),
                ],
                max_tokens: CONFIG.EVAL.WORKERS_AI_MAX_TOKENS,
                response_format: {
                    type: "json_schema",
                    json_schema: prompt.output_config?.format?.schema,
                },
            }),
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Fallback("timeout")), timeout);
            }),
        ])) as Inference;
        const value = data.response ?? data.choices?.[0]?.message?.content;
        const reply = (typeof value === "string" ? JSON.parse(value) : value) as Reply | undefined;
        const blocked =
            reply?.status === "BLOCKED" && Array.isArray(reply.ids) && !reply.ids.length;
        const valid = reply?.status === "OK" && validPick(reply.ids, assets);
        return {
            model: data.model,
            usage: data.usage,
            reply,
            outcome: blocked ? "BLOCKED" : valid ? "OK" : "invalid",
        };
    } finally {
        clearTimeout(timer);
    }
}

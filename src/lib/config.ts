export const MODES = ["intent", "reply"] as const;
export type Mode = (typeof MODES)[number];

export const CONFIG = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-02-cached-catalogue",
    ATYPICAL: ["yes", "no", "unknown"],
    EFFORT: "low",
    MAX_TOKENS: 2048,
    TIMEOUT_MS: 8_000,
    ROUND_TTL_MS: 30 * 60_000,
    TEXT_MAX: 1_000,
    REACTION_MAX: 250,
    BODY_MAX: 4_096,
    OPTIONS: 4,
    MEDIA_MAX_AGE: 300,
    EVAL: { TIMEOUT_MS: 32_000, REVERSED_EVERY: 8 },
    PRICE_USD_PER_MTOK: { input: 0.1, output: 0.5, longInput: 0.5, longOutput: 2.5, longAbove: 100_000, cacheWrite: 1.25, cacheRead: 0.1 },
} as const;

export const PATHS: Record<Mode, string> = { intent: "/intencja", reply: "/odpowiedz" };

export const ROUTES = { terms: "/regulamin", research: "/regulamin#badania", api: "/api/", rounds: "/api/rounds", choices: "/api/choices", media: "/media/" } as const;

export type Example = { id: string; mode: Mode; label: string; text: string; reaction?: string };

export const EXAMPLES: readonly Example[] = [
    {
        id: "decline-warmly",
        mode: "intent",
        label: "Odmów ciepło",
        text: "Dzięki za zaproszenie, ale dziś nie dam rady. Następnym razem chętnie!",
    },
    {
        id: "done-early",
        mode: "intent",
        label: "Pochwal się",
        text: "Projekt oddany przed terminem!",
    },
    {
        id: "meeting-email",
        mode: "reply",
        label: "Spotkanie zamiast maila",
        text: "Czy to spotkanie nie mogło być mailem?",
        reaction: "Chcę się zgodzić z przymrużeniem oka.",
    },
    {
        id: "monday-again",
        mode: "reply",
        label: "Znowu poniedziałek",
        text: "Jutro znowu poniedziałek…",
        reaction: "Chcę pocieszyć z humorem.",
    },
];

export const MODES = ["intent", "reply"] as const;
export const CATEGORIES = ["happy", "sad", "angry", "neutral"] as const;
export type Mode = (typeof MODES)[number];

export const CONFIG = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-04-emotion-categories",
    CATALOGUE_LANGUAGE: "en",
    ATYPICAL: ["yes", "no", "unknown"],
    EFFORT: "low",
    MAX_TOKENS: 2048,
    TIMEOUT_MS: 8_000,
    ROUND_TTL_MS: 30 * 60_000,
    TEXT_MAX: 1_000,
    REACTION_MAX: 250,
    BODY_MAX: 4_096,
    OPTIONS: CATEGORIES.length,
    USD_PER_MTOK: { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
    DAILY_BUDGET_USD: 10,
    BUDGET_WINDOW_MS: 24 * 60 * 60_000,
    RATE_LIMIT_IPV6_GROUPS: 4,
    MEDIA_MAX_AGE_S: 31_536_000,
    MEDIA_HOSTS: ["imgflip.com", "i.imgflip.com"],
    UNMETERED_COST_USD: 0.006,
    STATS_MIN_ROUNDS: 20,
    STATS_MAX_AGE_S: 300,
    DICTATION: false,
    EVAL: {
        TIMEOUT_MS: 15_000,
        REVERSED_EVERY: 8,
        WORKERS_AI_MODEL: "@cf/meta/llama-4-scout-17b-16e-instruct",
        WORKERS_AI_MAX_TOKENS: 128,
        WORKERS_AI_FIXTURE: "fixtures/catalogue.json",
    },
} as const;

export const BRAND = {
    foundation: "https://serio.org.pl",
    source: "https://github.com/serio-ngo/meme-protocol",
    icon: "/favicon.svg",
    logo: "/serio-logo.svg",
    accent: "#d81b60",
    accentHover: "#b3154f",
    accentText: "#8f103f",
    tint: "#fbe0ea",
    text: "#111111",
    background: "#fcfafb",
    surface: "#f3eef0",
    onAccent: "#ffffff",
    border: "#e7d8de",
} as const;

export const PATHS: Record<Mode, string> = { intent: "/intent", reply: "/reply" };
export const EXAMPLE_QUERY = "example";
export const LANGUAGES = ["en", "pl"] as const;
export const DEFAULT_LANGUAGE = LANGUAGES[0];
export const MEDIA_KEY = /^[a-z0-9-]+\.(?:png|jpg)$/;
export const SECURITY_HEADERS = {
    "content-security-policy": "frame-ancestors 'none'",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
} as const;
export const TERMS_LINKS = {
    contact: "kontakt@serio.org.pl",
    dataRetention:
        "https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data",
} as const;
export const ROUTES = {
    terms: "/terms",
    imageRights: "/terms#images",
    research: "/terms#research",
    api: "/api/",
    rounds: "/api/rounds",
    choices: "/api/choices",
    stats: "/api/stats",
    media: "/media/",
} as const;

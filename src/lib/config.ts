export const MODES = ["intent", "reply"] as const;
export const EMOTIONS = ["joy", "sadness", "surprise", "calm"] as const;
export const MEDIA_FILTERS = ["all", "image", "gif"] as const;
export type Mode = (typeof MODES)[number];
export type Feeling = (typeof EMOTIONS)[number];
export type Emotion = Record<Feeling, number>;
export type MediaFilter = (typeof MEDIA_FILTERS)[number];

export const CONFIG = {
    CATALOGUE_LANGUAGE: "en",
    GIPHY: { origin: "https://i.giphy.com", mark: "Powered By GIPHY" },
    ATYPICAL: ["yes", "no", "unknown"],
    TEXT_MAX: 1_000,
    OPTIONS: 4,
    EMOTION_MAX: 100,
    PAD_HOLD_MS: 350,
    PAD_SLOP_PX: 12,
    PAD_PULSE_MS: 300,
    SNACKBAR_MS: 6_000,
    DOWNLOAD_REVOKE_MS: 60_000,
    MOOD_MIN: 10,
    PAD_LABEL: { base: 0.45, scale: 160, strong: 35 },
    CHART: {
        cutout: "70%",
        padding: 40,
        ringGap: 22,
        lineGap: 9,
        votes: 34,
        label: 12,
        value: 16,
        bar: 18,
        barTop: 28,
        barMax: 56,
        tick: 13,
    },
} as const;

export const SERVER = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-05-sections",
    EFFORT: "low",
    MAX_TOKENS: 2048,
    TIMEOUT_MS: 8_000,
    ROUND_TTL_MS: 30 * 60_000,
    BODY_MAX: 4_096,
    USD_PER_MTOK: { input: 0.1, cacheWrite: 0.2, cacheRead: 0.01, output: 0.5 },
    RATE_LIMIT_IPV6_GROUPS: 4,
    MEDIA_ORIGINS: ["https://i.imgflip.com", "https://i.giphy.com"],
    GIF_MIME: "image/gif",
    MEDIA_TYPES: ["image/png", "image/jpeg", "image/gif"],
    UNMETERED_COST_USD: 0.006,
    STATS_MIN_ROUNDS: 20,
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
    answers: { yes: "#d81b60", no: "#2f6fdb", unknown: "#d98b0f" },
} as const;

export const PATHS: Record<Mode, string> = { intent: "/intent", reply: "/reply" };
export const EXAMPLE_QUERY = "example";
export const LANGUAGES = ["pl", "en"] as const;
export const LANGUAGE_NAMES = { pl: "Polski", en: "English" } as const;
export const DEFAULT_LANGUAGE = LANGUAGES[0];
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
    answers: "/api/answers",
} as const;

export const EMOTIONS = ["joy", "sadness", "surprise", "calm"] as const;
export const MEDIA_FILTERS = ["ascii", "image", "gif"] as const;
export const SETS = ["balanced", "literal", "abstract"] as const;
export type Feeling = (typeof EMOTIONS)[number];
export type Emotion = Record<Feeling, number>;
export type MediaFilter = (typeof MEDIA_FILTERS)[number];
export type SetType = (typeof SETS)[number];

export const CONFIG = {
    CATALOGUE_LANGUAGE: "en",
    GIPHY: { origin: "https://i.giphy.com", mark: "Powered By GIPHY" },
    ATYPICAL: ["yes", "no", "unknown"],
    TEXT_MAX: 1_000,
    OPTIONS: 4,
    EMOTION_MAX: 100,
    SWITCH_MS: 240,
    PAD_HOLD_MS: 350,
    PAD_PULSE_MS: 300,
    SNACKBAR_MS: 6_000,
    DOWNLOAD_REVOKE_MS: 60_000,
    MOOD_MIN: 10,
    PAD_LABEL: { strong: 35 },
    PAD_INSET_PX: 10,
    GLYPH_CELLS: 5,
    CAPTION_MAX: 40,
    MENU_GAP_PX: 6,
    CAPTION_DRAW: {
        size: 0.08,
        width: 0.92,
        shrink: 0.9,
        minPx: 6,
        stroke: 0.16,
        line: 1.05,
        base: 0.99,
    },
} as const;

export const DECOR = {
    pad: { cols: 15, rows: 9, plain: "·", axis: "+", point: "@" },
    spriteRevealMs: 900,
    spriteHoldMs: 2_200,
    spriteFadeMs: 900,
    spriteGapMs: 700,
    spriteOpacity: 0.16,
    spriteCell: 16,
    spriteChar: 12,
    spriteMaxVw: 40,
    spriteEdge: 16,
    spots: [
        [5, 12],
        [34, 6],
        [8, 70],
        [40, 76],
        [84, 5],
        [86, 84],
        [26, 42],
        [58, 3],
    ],
    stepShift: 3,
    stepSpots: [
        [3, 0],
        [44, 0],
        [6, 58],
        [62, 60],
        [86, 0],
    ],
} as const;

export const ASCII_ART = {
    selector: ".hero, .landing h2, .vs, .logo",
    ramp: " .:-=+*#%@",
    gamma: 0.6,
    charAspect: 0.6,
    sample: [3, 5],
    reveal: 450,
    cellMs: 120,
    page: {
        maxMs: 4_000,
        look: { holdMs: 250, revealMs: 800, cellMs: 250 },
        desktop: { min: 1024, width: 0.672 },
        bar: { ms: 3_000, upTo: 0.9, done: "=", todo: "-" },
    },
    skeleton: {
        mix: 35,
        inset: 0.2,
        look: { holdMs: 0, revealMs: 400, cellMs: 150, fade: 0 },
        block: ".compose",
        safetyMs: 8_000,
    },
    pad: 0.1,
    weight: 800,
    font: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    type: { divisor: 32, min: 1.6, max: 5, fontScale: 1.3, stroke: 0.12 },
    logo: { divisor: 44, min: 1.1, max: 3, fontScale: 1.4, stroke: 0.2 },
} as const;
export const ASCII_ICON = { baseline: 0.82, rows: 3, font: 1.15, icon: 0.2, sprite: 0.03 } as const;

export const GIF_MIME = "image/gif";

export const REQUEST_TIMEOUT_MS = 30_000;
export const RETRIES = 1;
export const CLIENT_TIMEOUT_MS = REQUEST_TIMEOUT_MS + 2_000;

export const SERVER = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-18-no-mode",
    DEFAULT_MEDIA: "image",
    PICK_EFFORT: "low",
    MAX_TOKENS: 6144,
    TIMEOUT_MS: REQUEST_TIMEOUT_MS,
    ROUND_TTL_MS: 30 * 60_000,
    ACTIVITY_TTL_MS: 24 * 60 * 60_000,
    BODY_MAX: 4_096,
    ROUNDS_BODY_MAX: 8_192,
    GRADE: {
        model: "claude-sonnet-5-5",
        maxTokens: 1024,
        maxChars: 8_000,
        bodyMax: 2 * 6 * 8_000 + 1_024,
    },
    USD_PER_MTOK: { input: 0.1, cacheWrite: 0.2, cacheRead: 0.01, output: 0.5 },
    RATE_LIMIT_IPV6_GROUPS: 4,
    MEDIA_ORIGINS: ["https://i.imgflip.com", CONFIG.GIPHY.origin],
    GIF_MIME,
    MEDIA_TYPES: ["image/png", "image/jpeg", "image/gif"],
    UNMETERED_COST_USD: 0.006,
    STATS_MIN_ROUNDS: 20,
    CAPTION: {
        model: "claude-haiku-5-5",
        promptVersion: "2026-12-10-captions-ironic",
        effort: "medium",
        words: { message: 5, alone: 3 },
        maxTokens: 2048,
    },
} as const;

export const PICK_CAPTIONS: Record<MediaFilter, boolean> = {
    ascii: true,
    image: false,
    gif: false,
};

export const PICKS: Record<MediaFilter, number> = { ascii: 6, image: 4, gif: 4 };

export const PRESETS: Record<MediaFilter, Record<SetType, readonly string[]>> = {
    ascii: {
        balanced: [
            "not-bad-obama",
            "jackie-chan-head-grab",
            "cry-wojak",
            "harry-potter-ok",
            "absolute-cinema",
            "question-rage-face",
        ],
        literal: [
            "lol-guy",
            "okay-guy-rage-face-2",
            "table-flip-guy",
            "thinking-meme",
            "fk-yeah",
            "tired-wojak",
        ],
        abstract: [
            "feels-good-man",
            "sad-frog",
            "determined-guy-rage-face",
            "poke-with-stick",
            "big-brain-wojak",
            "einstein-laugh",
        ],
    },
    image: {
        balanced: [
            "satisfied-seal",
            "barney-stinson-win",
            "blankie-the-shocked-dog",
            "baby-yoda-cry",
        ],
        literal: ["epic-handshake", "smiling-dolphin", "cat-shocked", "bulldogsad"],
        abstract: [
            "chuck-norris-approves",
            "relaxed-office-guy",
            "dogs-surprised",
            "crying-peter-parker",
        ],
    },
    gif: {
        balanced: [
            "ceelo-thats-cool-gif",
            "cookie-monster-clap-gif",
            "heidi-klum-wow-gif",
            "peter-holding-back-tears-gif",
        ],
        literal: [
            "grandpa-thumbs-up-gif",
            "abed-cool-cool-cool-gif",
            "cat-wait-what-gif",
            "alyssa-dabbing-tears-gif",
        ],
        abstract: [
            "shrek-content-shrug-gif",
            "bunny-clapping-gif",
            "janice-oh-my-god-gif",
            "belle-teardrop-gif",
        ],
    },
};

export const GIF_EXPORT = {
    inputBytes: 5 * 1024 * 1024,
    frames: 100,
    pixels: 15_000_000,
    outputBytes: 10 * 1024 * 1024,
    minDelayMs: 100,
    progressPct: 10,
} as const;

export function gifCeiling(so: {
    bytes?: number;
    frames?: number;
    pixels?: number;
    output?: number;
}) {
    if ((so.bytes ?? 0) > GIF_EXPORT.inputBytes) return "bytes";
    if ((so.frames ?? 0) > GIF_EXPORT.frames) return "frames";
    if ((so.pixels ?? 0) > GIF_EXPORT.pixels) return "pixels";
    if ((so.output ?? 0) > GIF_EXPORT.outputBytes) return "output";
    return null;
}

const ASCII_PRESET = {
    cols: 128,
    contrast: 0.5,
    density: 12,
    clip: 1,
    span: 128,
    shift: 24,
    still: 1,
    ease: 0.15,
    cut: 24,
    background: [17, 17, 17],
    ink: [252, 250, 251],
} as const;

const GLOW = {
    ...ASCII_PRESET,
    colour: false,
    lift: 0,
    background: [0, 0, 0],
    ramp: [
        [0, [40, 22, 70]],
        [0.35, [120, 60, 170]],
        [0.6, [232, 96, 160]],
        [0.82, [95, 211, 201]],
        [1, [232, 255, 250]],
    ],
    glow: [
        [5, 0.75],
        [14, 0.45],
    ],
} as const;

const CHRISTMAS = {
    ...GLOW,
    ramp: [
        [0, [18, 84, 50]],
        [0.35, [44, 172, 92]],
        [0.6, [244, 58, 70]],
        [0.82, [255, 204, 92]],
        [1, [255, 248, 228]],
    ],
    snow: { ink: [226, 244, 255], glyphs: "*+.", gap: 24, rowMs: 100 },
} as const;

export const ASCII = {
    logo: {
        height: 0.075,
        pad: 0.25,
        radius: 0.5,
        ink: [252, 250, 251],
        fill: [216, 27, 96],
        plate: [17, 17, 17],
    },
    parallel: 2,
    loader: {
        cols: 64,
        cell: [10, 16],
        font: 1.15,
        width: 0.84,
        ramp: ".:-=+*#%@",
        noise: "01<>/*+=#%",
        dim: "#4a3a48",
        solid: "#%@",
        ink: [0.2, 0.9],
        fade: 0.8,
        spread: 0.5,
        shimmer: 0.04,
        frameMs: 50,
        holdMs: 700,
        revealMs: 2_000,
        cellMs: 600,
    },
    scale: 2,
    maxWidth: 2_048,
    maxPixels: 16_000_000,
    probes: 10,
    colours: [256, 128, 64],
    margin: 0.92,
    ceilings: ["size", "bytes", "frames", "pixels"],
    versions: {
        asciiMono: { ...ASCII_PRESET, colour: false, lift: 0 },
        asciiColour: { ...ASCII_PRESET, colour: true, lift: 255 },
        asciiGlow: GLOW,
        afterGlow: GLOW,
        asciiGlowInvert: { ...GLOW, invert: true },
        asciiChristmas: CHRISTMAS,
    },
} as const;
export const ASCII_MEMES = {
    caption: { size: 0.006, line: 1.15, ink: [255, 255, 255], edge: [0, 0, 0] },
    upload: {
        gigabytes: 1,
        seconds: 60,
        fps: 10,
        frames: 300,
        pixels: 36_000_000,
        cells: 5_248,
        outputBytes: 20 * 1024 * 1024,
        rate: 4,
        seekMs: 5_000,
        nudgeMs: 500,
    },
    square: 512,
    zoom: 0.86,
    light: 127,
    luma: [0.2126, 0.7152, 0.0722],
    templates: {
        module: [
            [0.04, 0.5, 0.92, 0.18, 1],
            [0.04, 0.69, 0.92, 0.18, 1],
        ],
        face: [
            [0.04, 0.03, 0.92, 0.2, -1],
            [0.04, 0.67, 0.92, 0.2, 1],
        ],
    },
    presetCaptions: {
        pl: {
            balanced: [
                "NIEŹLE.",
                "ALE O CO CHODZI?",
                "NO I PŁACZĘ",
                "NO DOBRA.",
                "CZYSTE KINO",
                "ŻE CO?",
            ],
            literal: ["UMIERAM ZE ŚMIECHU", "OKEJ.", "MAM DOŚĆ", "HMM...", "TAK!", "PADAM"],
            abstract: ["JEST DOBRZE", "SMUTNO MI", "DAM RADĘ", "HALO? ŻYJESZ?", "GENIALNE", "HAHA"],
        },
        en: {
            balanced: [
                "NOT BAD.",
                "WAIT, WHAT?",
                "AND NOW I CRY",
                "OKAY, FINE.",
                "PURE CINEMA",
                "HUH?",
            ],
            literal: ["I'M DYING", "OKAY.", "I'M DONE", "HMM...", "YES!", "SO TIRED"],
            abstract: [
                "FEELS GOOD",
                "FEELING DOWN",
                "I GOT THIS",
                "HELLO? ALIVE?",
                "GENIUS",
                "HAHA",
            ],
        },
    },
} as const;

export const DEFAULT_MEDIA = "image";

export const ASCII_TOOLS = {
    atlas: {
        source: "https://sourceforge.net/projects/terminus-font/files/terminus-font-4.49/terminus-font-4.49.1.tar.gz/download",
        sha256: "d961c1b781627bf417f9b340693d64fc219e0113ad3a3af1a3424c7aa373ef79",
        font: "ter-u16b.bdf",
        licence: "OFL.TXT",
        regions: { x: 2, y: 4 },
        rows: { top: 1, height: 14 },
        letters: "ĄĆĘŁŃÓŚŹŻąćęłńóśźż",
        logoHeight: 48,
    },
    samples: {
        hard: { image: "note-passing", gif: "abed-cool-cool-cool-gif" },
        cols: [64, 96, 128],
        throttle: 4,
        origin: "https://ascii.test/",
    },
} as const;
export const ASCII_VERSIONS = [
    "original",
    "asciiMono",
    "asciiGlow",
    "asciiColour",
    "afterGlow",
    "asciiGlowInvert",
    "asciiChristmas",
] as const;
export const ASCII_TOGGLE = { label: "ASCII" } as const;
export const ASCII_MENUS = {
    picked: {
        versions: ["original", "asciiMono", "asciiGlow", "asciiColour", "asciiChristmas"],
        toggle: "asciiColour",
    },
    own: { versions: ["afterGlow", "asciiGlowInvert", "asciiChristmas"], toggle: "afterGlow" },
    upload: {
        versions: ["asciiColour", "afterGlow", "asciiGlowInvert", "asciiChristmas"],
        toggle: "afterGlow",
    },
} as const;

export const SOCIAL_CARD = { image: "/og-card.png", width: 1200, height: 630 } as const;
export const STRUCTURED_DATA = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    applicationCategory: "CommunicationApplication",
    operatingSystem: "Web",
    isAccessibleForFree: true,
    publisher: { "@type": "Organization" },
} as const;

export const HOME_DESCRIPTIONS = {
    pl: "Napisz, co chcesz przekazać, albo wklej wiadomość. Wybierz mem lub GIF z czterech propozycji.",
    en: "Write what you want to say or paste a message. Choose a meme or GIF from four suggestions.",
} as const;

export const CAPTION_STYLE = {
    font: "Impact, 'Arial Black', sans-serif",
    stroke: "#111111",
    fill: "#ffffff",
} as const;

export const BRAND_PAGE = {
    foundation: "https://serio.org.pl",
    source: "https://github.com/serio-ngo/meme-protocol",
    mark: "/meme-protocol-mark.svg",
    icon: "/favicon.svg",
    appleIcon: "/apple-touch-icon.png",
    name: "Meme Protocol",
    installIcons: [
        { src: "/icon-192.png", sizes: "192x192" },
        { src: "/icon-512.png", sizes: "512x512" },
        { src: "/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
    ],
} as const;
export const BRAND = {
    logo: "/serio-logo.svg",
    logoOnDark: "/serio-logo-on-dark.svg",
    accent: "#d81b60",
    background: "#fcfafb",
    border: "#e7d8de",
    night: CAPTION_STYLE.stroke,
} as const;
export const THEME = {
    accentHover: "#b3154f",
    accentText: "#8f103f",
    tint: "#fbe0ea",
    cool: "#4f6a86",
    coolTint: "#eef2f6",
    text: "#111111",
    surface: "#f3eef0",
    onAccent: CAPTION_STYLE.fill,
    card: "#ffffff",
    inkSoft: "#4a423a",
    control: "#857a67",
    danger: "#8e3b3b",
    dangerTint: "#f2b8b5",
    grid: "#f7f2f4",
    muted: "#6b6258",
    nightText: "#fcfafb",
    nightAccent: "#f08fb5",
    nightMuted: "#d9cfd3",
    art: "#d81b60",
    dotNo: "#2060a3",
    dotUnknown: "#7653a6",
    dotSkipped: "#596c35",
    dark: {
        background: "#111111",
        border: "#2c2a2b",
        art: "#e0306f",
        accentText: "#f08fb5",
        tint: "#331722",
        text: "#fcfafb",
        surface: "#242021",
        card: "#161415",
        inkSoft: "#d9cfd3",
        control: "#8d8086",
        danger: "#d99a8a",
        dangerTint: "#2e1a17",
        grid: "#1b1b1b",
        muted: "#d9cfd3",
        dotNo: "#93c1ea",
        dotUnknown: "#d5a6ee",
        dotSkipped: "#a9d083",
    },
    fonts: {
        display: "Pixelify Sans Variable",
        body: "Libre Franklin Variable",
        caption: CAPTION_STYLE.font,
    },
} as const;

export const EXAMPLE_QUERY = "example";
export const PREF = {
    language: "meme:language",
    media: "meme:media",
    answer: "meme:local-answer",
} as const;
export const THEME_KEY = "meme:theme";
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
export const SITE = "https://meme.serio.org.pl";
export const MANIFEST = { path: "/manifest.webmanifest", start: "/", display: "standalone" };
export const SITEMAP = "/sitemap.xml";
export const ALLOWED_CRAWLERS = ["*", "Google-Extended", "Applebot-Extended"];
export const SECURITY_TXT = { path: "/.well-known/security.txt", languages: "pl, en", days: 180 };
export const INDEXNOW = {
    file: "a2c078782e747f352db900cb255ef6d6",
    endpoint: "https://api.indexnow.org/indexnow",
    waitMs: 15 * 60_000,
    pollMs: 30_000,
} as const;
export const PREVIEW = {
    host: ".workers.dev",
    origin: "https://:branch-meme-protocol.adrian-801.workers.dev",
    slug: 39,
    assets: "https://:version.:subdomain.workers.dev/*",
};
export const ROUND_URL = "/api/rounds";
export const DOUBLE_CLICK_MS = 500;
export const SWIPE_CLOSE_PX = 80;
export const CHOICE_URL = "/api/choices";
export const CAPTION_URL = "/api/captions";
export const ANSWER_URL = "/api/answers";
export const ACTIVITY_URL = "/api/activity";
export const MODEL_URL = "/api/model";
export const ACTIVITY = {
    aiGenerated: 0,
    aiEdited: 1,
    manual: 2,
    autoCopy: 3,
    copyImage: 4,
    copyLink: 5,
    downloadStarted: 6,
    nativeShareCompleted: 7,
    exportedWithCaption: 8,
} as const;
export const ACTIVITY_SETTLE_MS = 5_000;
export const STATS_GROUPS = [...CONFIG.ATYPICAL, "skipped"] as const;
export const STATS_ROWS = {
    yes: "neurodivergent",
    no: "neurotypical",
    unknown: "unknown",
    skipped: "skipped",
} as const;
export const ROUTES = {
    stats: "/stats",
    ascii: "/ascii",
    terms: "/terms",
    imageRights: "/terms#images",
    research: "/terms#research",
    api: "/api/",
    rounds: ROUND_URL,
    choices: CHOICE_URL,
    answers: ANSWER_URL,
    captions: CAPTION_URL,
    activity: ACTIVITY_URL,
    model: MODEL_URL,
} as const;

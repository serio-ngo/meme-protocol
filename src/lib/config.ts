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
        [8, 44],
        [40, 40],
        [84, 5],
        [86, 46],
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
    selector: ".hero, .landing h2, .vs",
    ramp: " .:-=+*#%@",
    gamma: 0.6,
    charAspect: 0.6,
    sample: [3, 5],
    reveal: 450,
    cellMs: 120,
    page: {
        maxMs: 4_000,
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
} as const;
export const ASCII_ICON = { baseline: 0.82, rows: 3, font: 1.15, icon: 0.2, sprite: 0.03 } as const;

export const GIF_MIME = "image/gif";

export const REQUEST_TIMEOUT_MS = 30_000;
export const RETRIES = 1;
export const CLIENT_TIMEOUT_MS = REQUEST_TIMEOUT_MS + 2_000;

export const SERVER = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-30-one-prompt",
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
        maxTokens: 4096,
        minShare: 0.75,
        maxChars: 8_000,
        bodyMax: 2 * 6 * 8_000 + 1_024,
    },
    USD_PER_MTOK: { input: 0.1, cacheWrite: 0.2, cacheRead: 0.01, output: 0.5 },
    RATE_LIMIT_IPV6_GROUPS: 4,
    MEDIA_ORIGINS: ["https://i.imgflip.com", CONFIG.GIPHY.origin],
    GIF_MIME,
    MEDIA_TYPES: ["image/png", "image/jpeg", "image/gif"],
    UNMETERED_COST_USD: 0.002,
    STATS_MIN_ROUNDS: 20,
    ACCOUNT: {
        issuer: "https://accounts.google.com",
        jwks: "https://www.googleapis.com/oauth2/v3/certs",
        cookie: "__Host-account",
        sessionMs: 180 * 24 * 60 * 60_000,
        keptMs: 730 * 24 * 60 * 60_000,
        bodyMax: 512 * 1024,
    },
    SIGN: {
        firstDay: "2027-01-01",
        timeZone: "Europe/Warsaw",
        top: 10,
        user: { max: 20, pattern: "(?=.*\\S)[\\p{L}\\p{N} ._\\-]+" },
        model: "claude-sonnet-5-6",
        effort: "low",
        usdPerMtok: { input: 2, cacheWrite: 4, cacheRead: 0.1, output: 10 },
        name: { max: 60, pattern: "^[^\\s]+( [^\\s]+)?( [^\\s]+)?$" },
        noteMax: 200,
        tokenMs: 30 * 24 * 60 * 60_000,
        promptVersion: "2026-12-31-sign",
        pictureMax: 100,
        svgMax: 4_000,
        elements: [
            "svg",
            "g",
            "rect",
            "circle",
            "ellipse",
            "path",
            "polygon",
            "polyline",
            "line",
            "defs",
            "linearGradient",
            "radialGradient",
            "stop",
        ],
    },
} as const;

export const LIFE = {
    signMs: 24 * 60 * 60_000,
    fullMs: 4 * 24 * 60 * 60_000,
    restDays: 5,
    zoneMs: 2 * 60 * 60_000,
    cols: 40,
    near: "200px",
} as const;

export const SIGN = {
    svg: [480, 340],
    cols: [14, 24, 40, 128],
    years: [1980, 2005],
    marks: "@#o",
    points: { name: 50, years: 50, off: 10 },
    born: {
        years: [1940, 2010],
        share: 0.8,
        games: 5,
        known: { least: 0.5, from: 3, grow: 5, full: 30, fade: 45 },
        name: [0.25, 0.65],
        exact: [0.2, 0.5],
        ahead: 6,
    },
    made: [1983, 2000],
    played: 60,
    timeoutMs: 60_000,
    clientTimeoutMs: 62_000,
} as const;

export const CAPTION_WORDS = { message: 5, alone: 3 } as const;

export const PICKS: Record<MediaFilter, number> = { ascii: 6, image: 4, gif: 4 };
export const DOUBLES = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
] as const;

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

const NEW_YEAR = {
    ...GLOW,
    ramp: [
        [0, [30, 34, 110]],
        [0.35, [84, 92, 214]],
        [0.6, [226, 158, 62]],
        [0.82, [255, 214, 110]],
        [1, [255, 248, 228]],
    ],
    fireworks: {
        inks: [
            [255, 92, 138],
            [110, 226, 255],
            [255, 236, 150],
        ],
        glyphs: "*+.",
        gap: 48,
        rays: 12,
        reach: 10,
        rest: 4,
        stepMs: 100,
        top: 0.5,
    },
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
        mark: {
            font: '"Serio ASCII znak ascii"',
            text: ["[znak]", "\u2004"],
            night: ["#fcfafb", "#e0306f"],
            cols: 70,
            rows: 14,
            size: 24,
            baseline: 22,
        },
        cols: [80, 240],
        letter: 7,
        cell: [10, 20],
        font: 0.92,
        ramp: ".:-=+*#%@",
        noise: "01<>/*+=#%",
        dim: "#2c2a2b",
        solid: "#%@",
        ink: [0.2, 0.9],
        fade: 0.8,
        spread: 0.5,
        shimmer: 0.04,
        frameMs: 50,
        holdMs: 250,
        revealMs: 800,
        cellMs: 250,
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
        asciiNewYear: NEW_YEAR,
    },
} as const;
export const ASCII_MEMES = {
    caption: { size: 0.006, line: 1.15, ink: [255, 255, 255], edge: [0, 0, 0] },
    upload: {
        megabytes: 500,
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
} as const;

export const PRESET_CAPTIONS: Record<
    MediaFilter,
    Record<"pl" | "en", Record<SetType, readonly string[]>>
> = {
    ascii: {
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
    image: {
        pl: {
            balanced: ["BŁOGO.", "I O TO CHODZI", "ŻE CO?", "PRZYTUL"],
            literal: ["UMOWA STOI", "JEST DOBRZE", "NIEMOŻLIWE", "MAM DOŚĆ"],
            abstract: ["SZACUN", "PEŁEN LUZ", "WIDZIELIŚCIE TO?", "NIE PŁACZĘ"],
        },
        en: {
            balanced: ["PURE BLISS.", "THAT'S THE SPIRIT", "SAY WHAT?", "HUG ME"],
            literal: ["DEAL", "ALL GOOD", "NO WAY", "I'M DONE"],
            abstract: ["RESPECT", "ZERO STRESS", "DID YOU SEE THAT?", "I'M NOT CRYING"],
        },
    },
    gif: {
        pl: {
            balanced: ["LUZ", "BRAWO!", "O KURCZĘ", "TRZYMAM SIĘ"],
            literal: ["JESTEM ZA", "SPOKO", "CHWILA...", "COŚ MI WPADŁO"],
            abstract: ["MOŻE BYĆ", "JUPI!", "NIE WIERZĘ", "TRUDNO..."],
        },
        en: {
            balanced: ["NO WORRIES", "BRAVO!", "IMPRESSIVE", "HOLDING IT TOGETHER"],
            literal: ["I'M IN", "FINE BY ME", "HOLD ON...", "JUST ALLERGIES"],
            abstract: ["WHY NOT", "YAY!", "UNBELIEVABLE", "OH WELL..."],
        },
    },
};

export const DEFAULT_MEDIA = "ascii";

export const ASCII_TOOLS = {
    atlas: {
        source: "https://sourceforge.net/projects/terminus-font/files/terminus-font-4.49/terminus-font-4.49.1.tar.gz/download",
        sha256: "d961c1b781627bf417f9b340693d64fc219e0113ad3a3af1a3424c7aa373ef79",
        font: "ter-u16b.bdf",
        licence: "OFL.TXT",
        regions: { x: 2, y: 4 },
        rows: { top: 1, height: 14 },
        letters: "ĄĆĘŁŃÓŚŹŻąćęłńóśźż",
        logo: "/serio-logo-on-dark.svg",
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
    "asciiNewYear",
] as const;
export const ASCII_TOGGLE = { label: "ASCII" } as const;
export const ASCII_MENUS = {
    picked: {
        versions: ["original", "asciiMono", "asciiGlow", "asciiColour", "asciiNewYear"],
        toggle: "asciiColour",
    },
    own: { versions: ["afterGlow", "asciiGlowInvert", "asciiNewYear"], toggle: "afterGlow" },
    upload: {
        versions: ["asciiColour", "afterGlow", "asciiGlowInvert", "asciiNewYear"],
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
    about: "https://serio.org.pl/znak",
    source: "https://github.com/serio-ngo/meme-protocol",
    icon: "/favicon.svg",
    appleIcon: "/apple-touch-icon.png",
    name: "znak",
    installIcons: [
        { src: "/icon-192.png", sizes: "192x192" },
        { src: "/icon-512.png", sizes: "512x512" },
        { src: "/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
    ],
} as const;
export const BRAND = {
    accent: "#d81b60",
    background: "#fcfafb",
    border: "#e7d8de",
    night: CAPTION_STYLE.stroke,
} as const;
export const THEME = {
    tint: "#fbe0ea",
    text: "#111111",
    inkSoft: "#4a423a",
    control: "#857a67",
    grid: "#f7f2f4",
    muted: "#6b6258",
    nightText: "#fcfafb",
    nightAccent: "#f08fb5",
    nightMuted: "#d9cfd3",
    art: BRAND.accent,
    dotNo: "#2060a3",
    dotUnknown: "#7653a6",
    dotSkipped: "#596c35",
    dark: {
        border: "#2c2a2b",
        art: "#e0306f",
        tint: "#331722",
        inkSoft: "#d9cfd3",
        control: "#8d8086",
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
    profile: "meme:profile",
    theme: "meme:theme",
    times: "meme:times",
    account: "meme:account",
    consent: "meme:consent",
} as const;
export const RETIRED_PREFS = ["meme:local-answer", "meme:times-answer", "meme:answer"] as const;
export const HISTORY_MAX = 2_000;
export const CLICKS = ["copyImage", "copyLink", "downloadStarted", "nativeShareCompleted"] as const;
export const ACCOUNT = {
    client: "270032620310-ecitqqotvpu1caska3g6o0i42g7f6crs.apps.googleusercontent.com",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    handshake: "meme:sign-in",
    staleMs: 10 * 60_000,
    keepaliveMax: 60_000,
} as const;
export const CONSENT = {
    analytics: "G-P4BK0XWDQQ",
    ads: "AW-18485252948",
    script: "https://www.googletagmanager.com/gtag/js?id=",
    domain: ".serio.org.pl",
    ms: 180 * 24 * 60 * 60_000,
    keep: "^(utm_|_gl$|[dg]clid$|gclsrc$|[gw]braid$)",
    cookies: "^(_ga|_gcl)",
} as const;
export const LANGUAGES = ["pl", "en"] as const;
export const LANGUAGE_NAMES = { pl: "Polski", en: "English" } as const;
export const DEFAULT_LANGUAGE = LANGUAGES[0];
export const SECURITY_HEADERS = {
    "content-security-policy":
        "script-src 'self' 'sha256-GIzSja43G5u6v5fFGG8jmzela6iTALyrFa6+e5hhA0U=' https://www.googletagmanager.com/gtag/; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    "cross-origin-opener-policy": "same-origin",
    "permissions-policy": "camera=(), geolocation=(), payment=(), usb=()",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
} as const;
export const TERMS_LINKS = {
    contact: "kontakt@serio.org.pl",
    cloudflare: "https://www.cloudflare.com/cloudflare-customer-dpa/",
    anthropic: "https://www.anthropic.com/legal/data-processing-addendum",
    dataRetention:
        "https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data",
} as const;
export const SITE = "https://znak.serio.org.pl";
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
export const ANSWER_URL = "/api/answers";
export const ACTIVITY_URL = "/api/activity";
export const MODEL_URL = "/api/model";
export const PLAY_URL = "/api/plays";
export const LIKE_URL = "/api/likes";
export const SIGN_URL = "/api/signs";
export const LIFE_URL = "/api/life";
export const ACCOUNT_URL = "/api/account";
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
    times: "/times",
    profile: "/profile",
    terms: "/terms",
    research: "/terms#research",
    api: "/api/",
    rounds: ROUND_URL,
    choices: CHOICE_URL,
    answers: ANSWER_URL,
    activity: ACTIVITY_URL,
    model: MODEL_URL,
    plays: PLAY_URL,
    likes: LIKE_URL,
    signs: SIGN_URL,
    life: LIFE_URL,
    account: ACCOUNT_URL,
} as const;

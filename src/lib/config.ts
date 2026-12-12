export const MODES = ["intent", "reply"] as const;
export const EMOTIONS = ["joy", "sadness", "surprise", "calm"] as const;
export const MEDIA_FILTERS = ["ascii", "image", "gif"] as const;
export const SETS = ["balanced", "literal", "abstract"] as const;
export type Mode = (typeof MODES)[number];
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
    padCells: 12,
    spriteCycleMs: 8_000,
    spriteRevealMs: 2_400,
    spriteHoldMs: 2_600,
    spriteFadeMs: 2_200,
    spriteOpacity: 0.16,
    spriteCell: 16,
    spriteSteps: 5,
    spriteGap: 0.1,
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
    stepSpots: [
        [3, 0],
        [44, 0],
        [6, 58],
        [62, 60],
        [86, 0],
    ],
} as const;

export const GIF_MIME = "image/gif";

export const REQUEST_TIMEOUT_MS = 30_000;
export const RETRIES = 1;
export const CLIENT_TIMEOUT_MS = REQUEST_TIMEOUT_MS + 2_000;

export const SERVER = {
    MODEL: "claude-haiku-5-5",
    PROMPT_VERSION: "2026-12-09-set-pools",
    DEFAULT_MEDIA: "image",
    PICK_EFFORT: "low",
    MAX_TOKENS: 6144,
    TIMEOUT_MS: REQUEST_TIMEOUT_MS,
    ROUND_TTL_MS: 30 * 60_000,
    ACTIVITY_TTL_MS: 24 * 60 * 60_000,
    BODY_MAX: 4_096,
    ROUNDS_BODY_MAX: 8_192,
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

export const PRESETS: Record<Exclude<MediaFilter, "ascii">, Record<SetType, readonly string[]>> = {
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

export const ASCII = {
    logo: { height: 0.024, margin: [0.6, 0.45], colour: [154, 154, 162] },
    scale: 2,
    maxWidth: 2_048,
    maxPixels: 16_000_000,
    projectAfter: 0.25,
    ceilings: ["size", "bytes", "frames", "pixels", "output"],
    versions: {
        asciiMono: { ...ASCII_PRESET, colour: false, lift: 0 },
        asciiColour: { ...ASCII_PRESET, colour: true, lift: 255 },
        asciiGlow: GLOW,
        asciiGlowInvert: { ...GLOW, invert: true },
    },
} as const;
const STYLE = { ...ASCII_PRESET, colour: false, lift: 0, gamma: 0.6 } as const;
const CGA = [
    [0, 0, 0],
    [0, 0, 170],
    [0, 170, 0],
    [0, 170, 170],
    [170, 0, 0],
    [170, 0, 170],
    [170, 85, 0],
    [170, 170, 170],
    [85, 85, 85],
    [85, 85, 255],
    [85, 255, 85],
    [85, 255, 255],
    [255, 85, 85],
    [255, 85, 255],
    [255, 255, 85],
    [255, 255, 255],
] as const;
const TELETEXT = [
    [255, 0, 0],
    [0, 255, 0],
    [255, 255, 0],
    [0, 0, 255],
    [255, 0, 255],
    [0, 255, 255],
    [255, 255, 255],
] as const;

export const ASCII_STYLES = {
    classic: { name: "Classic Meme ASCII", ...STYLE, colour: true, lift: 255 },
    mono: { name: "Mono", ...STYLE },
    glow: { name: "AfterGlow", ...STYLE, ...GLOW, gamma: 0.6 },
    matrix: {
        name: "Matrix",
        ...STYLE,
        background: [0, 8, 0],
        ramp: [
            [0, [0, 60, 10]],
            [0.55, [0, 190, 60]],
            [1, [190, 255, 190]],
        ],
        glow: [[4, 0.35]],
    },
    amber: {
        name: "Amber CRT",
        ...STYLE,
        background: [14, 7, 0],
        ramp: [
            [0, [90, 45, 0]],
            [0.6, [255, 170, 0]],
            [1, [255, 232, 170]],
        ],
        glow: [[5, 0.5]],
    },
    gameboy: {
        name: "Game Boy",
        ...STYLE,
        background: [15, 56, 15],
        ramp: [
            [0, [48, 98, 48]],
            [0.55, [139, 172, 15]],
            [1, [205, 230, 120]],
        ],
    },
    neon: {
        name: "Neon",
        ...STYLE,
        background: [10, 0, 20],
        ramp: [
            [0, [90, 0, 140]],
            [0.5, [255, 40, 170]],
            [1, [90, 245, 255]],
        ],
        glow: [
            [6, 0.8],
            [16, 0.4],
        ],
    },
    thermal: {
        name: "Thermal",
        ...STYLE,
        background: [0, 0, 0],
        ramp: [
            [0, [40, 0, 80]],
            [0.35, [170, 0, 130]],
            [0.6, [255, 70, 0]],
            [0.85, [255, 210, 0]],
            [1, [255, 255, 235]],
        ],
    },
    blueprint: { name: "Blueprint", ...STYLE, background: [12, 54, 122], ink: [222, 240, 255] },
    newspaper: {
        name: "Newspaper",
        ...STYLE,
        invert: true,
        background: [242, 236, 222],
        ink: [26, 24, 22],
    },
    sepia: {
        name: "Sepia",
        ...STYLE,
        invert: true,
        background: [236, 222, 196],
        ramp: [
            [0, [150, 110, 70]],
            [0.6, [90, 58, 30]],
            [1, [45, 28, 12]],
        ],
    },
    ansi: {
        name: "ANSI / BBS",
        ...STYLE,
        gamma: 1,
        background: [0, 0, 0],
        blocks: "ansi",
        palette: CGA,
    },
    teletext: {
        name: "Teletext",
        ...STYLE,
        gamma: 1,
        background: [0, 0, 0],
        blocks: "teletext",
        palette: TELETEXT,
        cutoff: 46,
    },
    braille: {
        name: "Braille",
        ...STYLE,
        gamma: 1,
        background: [0, 0, 0],
        blocks: "braille",
        cutoff: 40,
    },
} as const;

export const ASCII_MEMES = {
    path: "/memes/",
    master: 320,
    colours: 64,
    style: "asciiGlow",
    caption: { size: 0.006, line: 1.15, ink: [255, 255, 255], edge: [0, 0, 0] },
    upload: { seconds: 10, fps: 10, seekMs: 5_000 },
    templates: {
        mix: [
            [0.04, 0.6, 0.92, 0.18, 1],
            [0.04, 0.79, 0.92, 0.18, 1],
        ],
        face: [
            [0.04, 0.03, 0.92, 0.2, -1],
            [0.04, 0.77, 0.92, 0.2, 1],
        ],
        choice: [
            [0.52, 0.04, 0.45, 0.42, 0],
            [0.52, 0.54, 0.45, 0.42, 0],
        ],
        distraction: [
            [0.4, 0.02, 0.3, 0.2, -1],
            [0.02, 0.02, 0.34, 0.2, -1],
        ],
        calm: [
            [0.04, 0.03, 0.92, 0.2, -1],
            [0.04, 0.77, 0.92, 0.2, 1],
        ],
    },
} as const;

export const ASCII_LIVE = false;
export const asciiOn = (hostname: string) =>
    ASCII_LIVE || hostname.endsWith(PREVIEW.host) || ASCII_ROUND.hosts.includes(hostname);
export const ASCII_ROUND = { hosts: ["localhost", "127.0.0.1"] as string[], sets: 1 };

export const ASCII_MIX = {
    promptVersion: "2026-12-12-ascii-mix",
    effort: "low",
    maxTokens: 2048,
    tile: 256,
    layouts: { "1x1": [1, 1], "1x2": [2, 1], "2x1": [1, 2] },
    modes: { glow: "asciiGlow", invert: "asciiGlowInvert" },
    memes: {
        "pepe-cry": "Pepe the frog crying, hands at the chin, grey background: I am really hurt.",
        "pepe-no-hands": "Pepe the frog crying, no hands, grey background: quiet sadness.",
        "pepe-hands-on-face":
            "Pepe the frog crying into his hands, grey background: I can't take this.",
        "pepe-the-frog": "Pepe the frog looking sad, grey background: sad.",
        chad: "Bearded calm man in profile, facing left: confident, unbothered.",
        "chad-eye-up": "Bearded man in profile, facing left, one brow raised: skeptical.",
        "troll-face": "Troll face grin: I am teasing you on purpose.",
        "y-u-no": "Rage face, arms up, dark background: why does this keep happening?!",
        "challenge-accepted-rage-face": "Smug face: challenge accepted.",
        "okay-guy-rage-face-2": "Sad face: okay... (resigned).",
        "feels-good-man": "Man with eyes closed, hands on cheeks: this feels so good.",
        "cry-wojak": "Wojak crying hard: devastated.",
        "soyjak-pointing": "Two bearded men pointing and gasping, facing right: look at that!",
        derp: "Derp face: clueless.",
        "lol-guy": "Laughing face: hilarious.",
        "not-okay-rage-face": "Face near tears: I am not okay with this.",
        "happy-guy-rage-face": "Face crying with joy: so happy.",
        "gasp-rage-face": "Horrified gasp, dark background: shocked by what I see.",
        "tired-wojak": "Exhausted wrinkled wojak: so tired.",
        "computer-guy": "Guy staring at a computer, facing left: can't believe what I read.",
        "determined-guy-rage-face": "Determined face: I will not give up.",
        "smirk-rage-face": "Smirk: smugly pleased.",
        "question-rage-face": "Thinking face: hmm, not sure.",
        "sweaty-concentrated-rage-face": "Sweating face: stressed under pressure.",
        "dumb-wojak": "Dumb wojak: I don't get it.",
        morpheus: "Morpheus offering two pills, dark background: a real choice.",
    },
    presets: [
        { layout: "1x1", memes: ["feels-good-man"], mode: "invert" },
        { layout: "1x2", memes: ["computer-guy", "not-okay-rage-face"], mode: "invert" },
        {
            layout: "2x1",
            memes: ["question-rage-face", "challenge-accepted-rage-face"],
            mode: "invert",
        },
        { layout: "1x1", memes: ["morpheus"], mode: "glow" },
    ],
    presetCaptions: {
        pl: ["JEST DOBRZE", "ŻE CO?!", "HMM...\nWYZWANIE PRZYJĘTE", "SERIO?"],
        en: ["ALL GOOD", "WAIT, WHAT?!", "HMM...\nCHALLENGE ACCEPTED", "REALLY?"],
    },
} as const;
export const OFFERED_MEDIA = MEDIA_FILTERS.filter((m) => ASCII_LIVE || m !== "ascii");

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
    sheet: [
        ["face-frog-smug-plain", "A NIE MÓWIŁEM?"],
        ["face-frog-crying-plain", "PONIEDZIAŁEK."],
        ["choice-frog-disgust-delighted", "PRACA\nKOCYK"],
        ["distraction-frog-wow-angry-pizza", "JA\nDRUGA PIZZA"],
        ["calm-frog-content-fire-mug", "JEST DOBRZE."],
    ],
    samples: {
        hard: { image: "note-passing", gif: "abed-cool-cool-cool-gif" },
        cols: [64, 96, 128],
        throttle: 4,
        origin: "https://ascii.test/",
    },
} as const;
export const ASCII_VERSIONS = ["original", "asciiGlow", "asciiGlowInvert"] as const;
export const ASCII_TOGGLE = { label: "ASCII", version: "asciiGlow" } as const;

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

export const BRAND = {
    foundation: "https://serio.org.pl",
    source: "https://github.com/serio-ngo/meme-protocol",
    mark: "/meme-protocol-mark.svg",
    icon: "/favicon.svg",
    appleIcon: "/apple-touch-icon.png",
    logo: "/serio-logo.svg",
    name: "Meme Protocol",
    installIcons: [
        { src: "/icon-192.png", sizes: "192x192" },
        { src: "/icon-512.png", sizes: "512x512" },
        { src: "/icon-maskable-512.png", sizes: "512x512", purpose: "maskable" },
    ],
    accent: "#d81b60",
    accentHover: "#b3154f",
    accentText: "#8f103f",
    tint: "#fbe0ea",
    cool: "#4f6a86",
    coolTint: "#eef2f6",
    text: "#111111",
    background: "#fcfafb",
    surface: "#f3eef0",
    onAccent: CAPTION_STYLE.fill,
    border: "#e7d8de",
    card: "#ffffff",
    inkSoft: "#4a423a",
    control: "#857a67",
    danger: "#8e3b3b",
    dangerTint: "#f2b8b5",
    grid: "#f7f2f4",
    muted: "#6b6258",
    night: CAPTION_STYLE.stroke,
    nightText: "#fcfafb",
    nightAccent: "#f08fb5",
    nightMuted: "#d9cfd3",
    fonts: {
        display: "Pixelify Sans Variable",
        body: "Libre Franklin Variable",
        caption: CAPTION_STYLE.font,
    },
} as const;

export const PATHS: Record<Mode, string> = { intent: "/intent", reply: "/reply" };
export const EXAMPLE_QUERY = "example";
export const PREF = {
    language: "meme:language",
    mode: "meme:mode",
    media: "meme:media",
    answer: "meme:local-answer",
} as const;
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
    assets: "https://:version.:subdomain.workers.dev/*",
};
export const ROUND_URL = "/api/rounds";
export const DOUBLE_CLICK_MS = 500;
export const SWIPE_CLOSE_PX = 80;
export const CHOICE_URL = "/api/choices";
export const CAPTION_URL = "/api/captions";
export const ANSWER_URL = "/api/answers";
export const ACTIVITY_URL = "/api/activity";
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
} as const;

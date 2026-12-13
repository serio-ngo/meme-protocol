import { DEFAULT_LANGUAGE, LANGUAGES, MODES, PATHS, ROUTES, type Mode } from "./config.ts";
import { pl, plTerms } from "./translations.pl.ts";

export type Language = (typeof LANGUAGES)[number];

export const localPath = (language: Language, path: string) =>
    language === DEFAULT_LANGUAGE ? path : `/${language}${path === "/" ? "" : path}`;

export const siteUrls = (site: URL | string) =>
    LANGUAGES.flatMap((language) =>
        ["/", ...MODES.map((mode) => PATHS[mode]), ROUTES.ascii, ROUTES.terms, ROUTES.stats].map(
            (path) => new URL(localPath(language, path), site).href,
        ),
    );

export const languagePaths = () =>
    LANGUAGES.map((language) => ({
        params: { lang: language === DEFAULT_LANGUAGE ? undefined : language },
        props: { language },
    }));

export function preferredLanguage(headers: Headers): Language {
    const preferences = (headers.get("accept-language") ?? "")
        .toLowerCase()
        .split(",")
        .map((entry) => {
            const [range = "", ...parameters] = entry.trim().split(";");
            const quality = parameters.map((p) => p.trim()).find((p) => p.startsWith("q="));
            return {
                range: range.trim().split("-")[0],
                weight: quality === undefined ? 1 : Number(quality.slice(2)),
            };
        })
        .filter(({ weight }) => weight >= 0 && weight <= 1);
    preferences.sort((a, b) => b.weight - a.weight);
    for (const { range, weight } of preferences) {
        if (weight === 0) continue;
        if (range === "*") {
            const language = LANGUAGES.find((l) => !preferences.some((p) => p.range === l));
            if (language) return language;
        } else if (LANGUAGES.includes(range as Language)) {
            return range as Language;
        }
    }
    return DEFAULT_LANGUAGE;
}

type ExampleCopy = { label: string; text: string };
const exampleData: readonly ({ id: string; mode: Mode } & Record<Language, ExampleCopy>)[] = [
    {
        id: "done-early",
        mode: "intent",
        en: { label: "Success!", text: "Project done early!" },
        pl: { label: "Sukces!", text: "Projekt oddany przed czasem!" },
    },
    {
        id: "decline-warmly",
        mode: "intent",
        en: { label: "Decline", text: "Can't make it today, next time!" },
        pl: { label: "Odmowa", text: "Dziś nie dam rady, następnym razem!" },
    },
    {
        id: "success-received",
        mode: "reply",
        en: { label: "Success!", text: "Project done early!" },
        pl: { label: "Sukces!", text: "Projekt oddany przed czasem!" },
    },
    {
        id: "decline-received",
        mode: "reply",
        en: { label: "Decline", text: "Can't make it today, next time!" },
        pl: { label: "Odmowa", text: "Dziś nie dam rady, następnym razem!" },
    },
];

export type Example = { id: string; mode: Mode } & ExampleCopy;
export const examples = (language: Language): Example[] =>
    exampleData.map(({ id, mode, [language]: copy }) => ({ id, mode, ...copy }));

const en = {
    home: "Express it with a meme",
    asciiPage: {
        title: "Turn into ASCII",
        description:
            "Turn an image, GIF or short video into ASCII art in your browser. The file never leaves your device.",
        pick: "Choose, drop or paste an image, GIF or video",
        steps: ["Choose a file", "Choose a style", "Download or share"],
    },
    hero: ["Say", "it with", "a meme"],
    modeDescription: {
        intent: "Describe what you want to say and choose from four memes.",
        reply: "Paste a message and choose a meme to reply with.",
    },
    skip: "Skip to content",
    foundation: "SERIO Foundation",
    foundationWord: "foundation",
    source: "Code",
    flow: {
        termsNotice: "By using the app, you accept the",
        media: "Media",
        ascii: "ASCII",
        image: "Image",
        gif: "GIF",
        mode: "Mode",
        intent: "Intent",
        reply: "Reply",
        examples: "Examples",
        message: "Message",
        prompt: "Write what you want to say with a meme.",
        limit: "Limit",
        submit: "Show memes",
        loading: "Loading…",
        javascript: "Enable JavaScript",
        retry: "Try again",
        cancel: "Cancel",
        alreadyPicked: "This round already has a choice. Showing the saved result.",
        humanPick: "Your pick",
        aiPick: "AI",
        download: "Download",
        open: "Open",
        source: "Source",
        edit: "Edit",
        again: "Restart",
        mood: ["Set the ", "meme", " mood"],
        copyImage: "Copy image",
        copyLink: "Copy link",
        original: "Original",
        asciiMono: "ASCII mono",
        asciiGlow: "ASCII glow",
        asciiColour: "ASCII colour",
        afterGlow: "AfterGlow",
        asciiGlowInvert: "AfterGlow + invert",
        versions: "Versions",
        join: "Join",
        move: "Move",
        share: "Share",
        captionAi: "AI caption",
        writing: "Writing…",
        editCaption: "Edit caption",
        caption: "Caption",
        done: "Done",
        sets: "Meme sets",
        balanced: "Balanced",
        literal: "Literal",
        abstract: "Abstract",
        atypical: "Are you neurodivergent?",
        localAnswer: "Answering lets us save it with this round. Changes apply to future rounds.",
        tabOnly: "Browser storage unavailable. This change applies only in this tab.",
        previewOnly: "GIF captions are preview only.",
        forgetAnswer: "Delete answer",
        yes: "Yes",
        no: "No",
        unknown: "Not sure",
        anonymous: "Anonymous",
        details: "Details",
        required: "Required",
        copied: "Copied",
        copyFailed: "Copy failed",
        expired: "Round expired",
        result: "Results",
        random: "Fallback set, not matched by AI",
        match: "Same pick",
        dictate: "Dictate",
        listening: "Listening…",
        voiceDenied: "No access to the microphone.",
        stats: "Statistics",
        agreement:
            "Agreement with AI. The percentage by each dot is the group’s share of the measurements shown.",
        compared: "Measurements shown",
        neurodivergent: "Neurodivergent",
        neurotypical: "Neurotypical",
        total: "Overall agreement",
        skipped: "No answer",
        different: "Different from AI",
        joy: "Joy",
        sadness: "Sadness",
        surprise: "Surprise",
        calm: "Calm",
        neutral: "Neutral",
        fullscreen: "Full screen",
        close: "Close",
        language: "Language",
    },
    landing: {
        write: "Write",
        show: "Express emotions",
        pick: "Pick a meme",
        says: "Your intent → Your meme",
        everyone: "For everyone",
        noAds: "No ads",
        open: "Open code",
        research: "SERIO Foundation research",
        voluntary: "Voluntary",
        safe: "Safe",
    },
    errors: {
        missing: "Not found",
        bodyTooLong: "Too much data",
        invalid: "Invalid data",
        rateLimit: "Retry in 1 min",
    },
};

const enTerms = {
    title: "Terms of use",
    description: "Meme Protocol terms of use, image sources and data.",
    effective: "Effective 8 December 2026.",
    publisherTitle: "Publisher and contact",
    publisher:
        "Meme Protocol is published by Fundacja Serio, ul. Lema 2C/57, 80-126 Gdańsk, KRS 0001260622, NIP 5833576778, REGON 545486785. Contact us at",
    serviceTitle: "What the service does",
    service:
        "Enter what you want to say or a message you want to reply to. The service shows four memes in each of three sets. Copy your choice and send it in your messaging app. You can use the service without an account. By using the app, you accept these terms.",
    imagesTitle: "Image sources and rights",
    images: "In ASCII mode your browser turns meme templates from Imgflip into ASCII art, shown without a source link; every ASCII file carries a small serio logo. On the ASCII page your browser converts the file you choose on your device and does not send it to us. The images are meme templates published on Imgflip, and the animated GIFs are published on GIPHY. Your browser loads each image directly from Imgflip or GIPHY, and we do not keep copies. Each image links to its source file. GIFs from GIPHY carry a Powered By GIPHY mark. Copying an image does not grant any additional rights to use it. If you hold the rights to an image and want it removed, write to",
    takedown: "We will remove it.",
    gifUse: "You may download and share captioned GIFs only for non-commercial use and only as permitted by the rights to the original.",
    textTitle: "Your text",
    textBeforeLink:
        "Our server sends your text to Anthropic, which picks four images from our catalogue and, when you ask, writes a caption. Anthropic handles storage according to its",
    retention: "data retention policy",
    textAfterLink:
        "We do not store your text. Please leave out personal or confidential information.",
    researchTitle: "What we record",
    research:
        "For each round, we record the mode, example (if used), memes shown and their order, the mood you set (joy, sadness, surprise, calm), AI's choice, your choice, the emotion of both chosen memes, time, and technical details such as the model and prompt versions and the error when we showed a fallback set. We also store which of the three sets (balanced, literal, abstract) the round came from; each set is its own round. We also store whether it showed ASCII memes, images or GIFs, and which of the four memes were captioned, copied, downloaded or shared. We do not store caption text. We do not record your IP address or a personal identifier. We save the round result whether or not you answer the neurodivergence question. At the end you can choose to tell us whether you are neurodivergent. Selecting an answer gives us permission to store it with the round. This browser remembers your consent and answer and adds it to your next rounds. “Delete answer” removes them from this browser; later rounds are stored without it. We use this data to compile aggregate statistics on how people and AI understand memes. We cannot link these records to you, so we cannot identify or delete your individual records on request.",
    recipientsTitle: "Data recipients",
    cloudflare: "Cloudflare processes data on our behalf to host the service and store round data.",
    anthropic: "Anthropic processes the text from each round to select memes and write captions.",
    imgflip:
        "Imgflip and GIPHY deliver the meme images to your browser and receive your IP address when they do.",
    transfers:
        "These companies may process data outside the European Economic Area, including in the United States.",
    cookiesTitle: "Cookies",
    cookies:
        "The service uses no cookies, analytics or advertising. Your browser remembers the language, mode and format you select. The Chrome extension sends selected text for meme selection only when you choose Reply with a meme. Clear this site’s data to remove remembered choices.",
    availabilityTitle: "Service availability",
    availability:
        "The service comes without a guarantee. When meme selection is unavailable or a request is blocked, we show a fixed fallback set and tell you.",
    licencesTitle: "Licences",
    licences: "The code is licensed under MIT. Image rights belong to their creators.",
    changesTitle: "Changes to these terms",
    changes: "We announce changes on this page and update the effective date.",
};

export const COPY: Record<Language, typeof en> = { en, pl };
export const TERMS: Record<Language, typeof enTerms> = { en: enTerms, pl: plTerms };
export type FlowCopy = typeof en.flow;

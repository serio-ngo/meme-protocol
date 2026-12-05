import { DEFAULT_LANGUAGE, LANGUAGES, type Mode } from "./config.ts";
import { pl, plTerms } from "./translations.pl.ts";

export type Language = (typeof LANGUAGES)[number];

export const localPath = (language: Language, path: string) =>
    language === DEFAULT_LANGUAGE ? path : `/${language}${path === "/" ? "" : path}`;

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

type ExampleCopy = { label: string; text: string; reaction?: string };
const exampleData: readonly ({ id: string; mode: Mode } & Record<Language, ExampleCopy>)[] = [
    {
        id: "decline-warmly",
        mode: "intent",
        en: {
            label: "Decline",
            text: "Thanks for inviting me, but I can't make it today. I'd love to join next time!",
        },
        pl: {
            label: "Odmowa",
            text: "Dzięki za zaproszenie, ale dziś nie dam rady. Następnym razem chętnie!",
        },
    },
    {
        id: "done-early",
        mode: "intent",
        en: { label: "Good news", text: "I submitted the project ahead of schedule!" },
        pl: { label: "Sukces", text: "Projekt oddany przed terminem!" },
    },
    {
        id: "meeting-email",
        mode: "reply",
        en: {
            label: "Meeting",
            text: "Could this meeting have been an email?",
            reaction: "I want to agree with a wink.",
        },
        pl: {
            label: "Spotkanie",
            text: "Czy to spotkanie nie mogło być mailem?",
            reaction: "Chcę się zgodzić z przymrużeniem oka.",
        },
    },
    {
        id: "monday-again",
        mode: "reply",
        en: {
            label: "Monday",
            text: "Tomorrow is Monday again…",
            reaction: "I want to cheer them up with a joke.",
        },
        pl: {
            label: "Poniedziałek",
            text: "Jutro znowu poniedziałek…",
            reaction: "Chcę pocieszyć z humorem.",
        },
    },
];

export type Example = { id: string; mode: Mode } & ExampleCopy;
export const examples = (language: Language): Example[] =>
    exampleData.map(({ id, mode, [language]: copy }) => ({ id, mode, ...copy }));

const en = {
    home: "Say it with a meme",
    skip: "Skip to content",
    foundation: "SERIO Foundation",
    source: "Code",
    flow: {
        mode: "Mode",
        intent: "Intent",
        reply: "Reply",
        examples: "Examples",
        message: "Message",
        reaction: "Reaction",
        optional: "Optional",
        limit: "Limit",
        submit: "Show memes",
        loading: "Loading…",
        javascript: "Enable JavaScript",
        copyImage: "Copy",
        none: "None",
        retry: "Try again",
        fresh: "New memes",
        humanPick: "Your pick",
        aiPick: "AI",
        download: "Download",
        openImage: "Open image",
        source: "Source",
        edit: "Edit",
        again: "Restart",
        atypical: "Are you neurodivergent?",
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
        random: "Random · No AI",
        match: "Same pick",
        saved: "Saved",
        dictate: "Dictate",
        listening: "Listening…",
        voiceDenied: "No access to the microphone.",
        voiceFailed: "The microphone failed. Try again.",
        stats: "Statistics",
        rounds: "Rounds",
        votes: "Votes",
        different: "Different from AI",
        joy: "Joy",
        sadness: "Sadness",
        surprise: "Surprise",
        calm: "Calm",
        neutral: "Neutral",
        memes: "Memes",
        fullscreen: "Full screen",
        close: "Close",
        language: "Language",
    },
    errors: {
        missing: "Not found",
        bodyTooLong: "Too much data",
        invalid: "Invalid data",
        rateLimit: "Retry in 1 min",
        conflict: "Already saved",
    },
};

const enTerms = {
    title: "Terms of use",
    description: "Meme Protocol terms of use, image sources and data.",
    effective: "Effective 4 December 2026.",
    publisherTitle: "Publisher and contact",
    publisher:
        "Meme Protocol is published by Fundacja Serio, ul. Lema 2C/57, 80-126 Gdańsk, KRS 0001260622, NIP 5833576778, REGON 545486785. Contact us at",
    serviceTitle: "What the service does",
    service:
        "Enter what you want to say or a message you want to reply to. The service shows four memes. Copy your choice and send it in your messaging app. You can use the service without an account.",
    imagesTitle: "Image sources and rights",
    images: "The images are meme templates published on Imgflip. Your browser loads each image directly from Imgflip, and we do not keep copies. Each image links to its source page. Copying an image does not grant any additional rights to use it. If you hold the rights to an image and want it removed, write to",
    takedown: "We will remove it.",
    textTitle: "Your text",
    textBeforeLink:
        "Our server sends your text to Anthropic, which picks four images from our catalogue. Anthropic handles storage according to its",
    retention: "data retention policy",
    textAfterLink:
        "We do not store your text. Please leave out personal or confidential information.",
    researchTitle: "What we record",
    research:
        "For each round, we record the mode, example (if used), memes shown and their order, AI's choice, your choice, time, and technical details such as the model and prompt versions and the reason for any random selection. We do not record your IP address or a personal identifier. At the end you can choose to tell us whether you are neurodivergent. Selecting an answer gives us permission to store it with the round. We use this data to compile aggregate statistics on how people and AI understand memes. We cannot link these records to you, so we cannot identify or delete your individual records on request.",
    recipientsTitle: "Data recipients",
    cloudflare: "Cloudflare processes data on our behalf to host the service and store round data.",
    anthropic: "Anthropic processes the text from each round to select memes.",
    imgflip:
        "Imgflip delivers the meme images to your browser and receives your IP address when it does.",
    transfers:
        "These companies may process data outside the European Economic Area, including in the United States.",
    cookiesTitle: "Cookies",
    cookies:
        "The service uses no cookies, analytics or advertising. Your draft stays in your browser until you close the tab.",
    availabilityTitle: "Service availability",
    availability:
        "The service comes without a guarantee. When meme selection is unavailable, we show four random memes and tell you.",
    licencesTitle: "Licences",
    licences: "The code is licensed under MIT. Image rights belong to their creators.",
    changesTitle: "Changes to these terms",
    changes: "We announce changes on this page and update the effective date.",
};

export const COPY: Record<Language, typeof en> = { en, pl };
export const TERMS: Record<Language, typeof enTerms> = { en: enTerms, pl: plTerms };
export type FlowCopy = typeof en.flow;

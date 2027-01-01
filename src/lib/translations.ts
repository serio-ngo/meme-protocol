import { ASCII_MEMES, BRAND_PAGE, DEFAULT_LANGUAGE, LANGUAGES, ROUTES } from "./config.ts";
import { pl, plTerms } from "./translations.pl.ts";

export type Language = (typeof LANGUAGES)[number];

export const localPath = (language: Language, path: string) =>
    language === DEFAULT_LANGUAGE ? path : `/${language}${path === "/" ? "" : path}`;

export const siteUrls = (site: URL | string) =>
    LANGUAGES.flatMap((language) =>
        ["/", ROUTES.ascii, ROUTES.times, ROUTES.terms, ROUTES.stats].map(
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
const exampleData: readonly ({ id: string } & Record<Language, ExampleCopy>)[] = [
    {
        id: "done-early",
        en: { label: "Success!", text: "Project done early!" },
        pl: { label: "Sukces!", text: "Projekt oddany przed czasem!" },
    },
    {
        id: "decline-warmly",
        en: { label: "Decline", text: "Can't make it today, next time!" },
        pl: { label: "Odmowa", text: "Dziś nie dam rady, następnym razem!" },
    },
];

export type Example = { id: string } & ExampleCopy;
export const examples = (language: Language): Example[] =>
    exampleData.map(({ id, [language]: copy }) => ({ id, ...copy }));

const en = {
    home: "Express it with a meme",
    asciiPage: {
        title: "Turn into ASCII",
        description: `Turn an image, GIF or the first ${ASCII_MEMES.upload.seconds} seconds of a video (up to ${ASCII_MEMES.upload.megabytes} MB) into ASCII art in your browser. The file never leaves your device.`,
        pick: "Choose, drop or paste an image, GIF or video",
        steps: ["Choose a file", "Choose a style", "Download or share"],
    },
    times: {
        title: "Sign of the times",
        description:
            "Name the thing or event in the picture and say when it was. A different Polish memory every day.",
        what: "What is it?",
        when: "When?",
        choose: "This one",
        was: "It was",
        you: "You",
        like: "Like",
        user: "Username",
        consent:
            "By saving your username, you agree to show it with your score on the board of the day. Later results go there without asking.",
        save: "Add to the board",
        stop: "Delete username",
        best: "Best today",
        born: "Born",
        next: "Next sign",
    },
    hero: ["Say", "it with", "a meme"],
    skip: "Skip to content",
    theme: "Dark theme",
    foundation: "SERIO Foundation",
    foundationWord: "foundation",
    source: "Code",
    flow: {
        termsNotice: "By using the app, you accept the",
        media: "Media",
        ascii: "ASCII",
        image: "Image",
        gif: "GIF",
        examples: "Examples",
        message: "Message",
        prompt: "Write what you want to say with a meme.",
        limit: "Limit",
        submit: "Show memes",
        loading: "Loading…",
        javascript: "Enable JavaScript",
        retry: "Try again",
        alreadyPicked: "This round already has a choice. Showing the saved result.",
        humanPick: "Your pick",
        aiPick: "AI",
        download: "Download",
        open: "Open",
        source: "Source",
        edit: "Edit",
        again: "Restart",
        mood: "Set the mood",
        copyImage: "Copy image",
        copyLink: "Copy link",
        original: "Original",
        asciiMono: "ASCII mono",
        asciiGlow: "ASCII glow",
        asciiColour: "ASCII colour",
        afterGlow: "AfterGlow",
        asciiGlowInvert: "AfterGlow + invert",
        asciiNewYear: "ASCII New Year",
        versions: "Versions",
        move: "Move",
        turn: "Turn",
        share: "Share",
        editCaption: "Edit caption",
        caption: "Caption",
        done: "Done",
        sets: "Meme sets",
        balanced: "Balanced",
        literal: "Literal",
        abstract: "Abstract",
        atypical: "Are you neurodivergent?",
        localAnswer:
            "By answering, you agree that we store your answer with this and later results across the site, always without your username. Changes apply to later results.",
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
    description: `${BRAND_PAGE.name} terms of use, image sources and data.`,
    effective: "Effective 2 January 2027.",
    publisherTitle: "Publisher and contact",
    publisher: `${BRAND_PAGE.name} is published by Fundacja Serio, ul. Lema 2C/57, 80-126 Gdańsk, KRS 0001260622, NIP 5833576778, REGON 545486785. Contact us at`,
    serviceTitle: "What the service does",
    service:
        "Enter what you want to say. The service shows four memes in each of three sets. Copy your choice and send it in your messaging app. You can use the service without an account. By using the app, you accept these terms.",
    imagesTitle: "Image sources and rights",
    images: "In ASCII mode your browser turns meme templates from Imgflip into ASCII art, shown without a source link; every ASCII file carries a small serio logo. On the ASCII page your browser converts the file you choose on your device and does not send it to us. The images are meme templates published on Imgflip, and the animated GIFs are published on GIPHY. Your browser loads each image directly from Imgflip or GIPHY, and we do not keep copies. Each image links to its source file. GIFs from GIPHY carry a Powered By GIPHY mark. Copying an image does not grant any additional rights to use it. If you hold the rights to an image and want it removed, write to",
    takedown: "We will remove it.",
    gifUse: "You may download and share captioned GIFs only for non-commercial use and only as permitted by the rights to the original.",
    textTitle: "Your text",
    textBeforeLink:
        "Our server sends your text to Anthropic, which picks four images from our catalogue and writes their captions. Anthropic handles storage according to its",
    retention: "data retention policy",
    textAfterLink:
        "We do not store your text. Please leave out personal or confidential information.",
    researchTitle: "What we record",
    research:
        "We record the result of every meme round and every finished game of Sign of the times, also when you skip the neurodivergence question. For each round, we record the example (if used), memes shown and their order, the mood you set (joy, sadness, surprise, calm), AI's choice, your choice, the emotion of both chosen memes, time, the set (balanced, literal, abstract; each set is its own round), the kind of memes (ASCII, images or GIFs) and which of the four memes were captioned, copied, downloaded or shared. We do not store caption text. For each game, we record the sign of the day, the order of the names, AI's choice, your choice, how many years off you were and the date without the hour. When AI drew the sign, we do not record with the game which sign it was or what AI chose. For rounds and games we also record technical details such as the model and prompt versions and the error when we showed a fallback set. We do not record your IP address, username or any other personal identifier with them. After a result you can choose to tell us whether you are neurodivergent. Selecting an answer gives us permission to store it with this and later results across the site, always without your username. In the meme rounds this also covers results you picked earlier in the other sets for the same text. This browser remembers your answer and adds it to later results. “Delete answer”, in the meme rounds and in the game, removes it from this browser; later results are stored without it. We use this data to compile aggregate statistics on how people and AI understand memes and signs. The game statistics cover only signs of the day from finished days. The records of rounds and games hold no username or other identifier, so we cannot find or delete them later on request. When few people play on a day, someone could still try to guess a person’s answer from the board of the day and the statistics. If you save a username after a game, it goes to the board of the day with your score and the time you opened the game, separately from the record of the game. The username and the score are public there. Later results of signs of the day go there without asking until you choose “Delete username”, which removes the username from this browser but not from today’s board. We delete the board the first time anyone opens the game on a later day. We never send or store a username together with an answer to the neurodivergence question. A like adds to a counter, and we store an AI-made sign once someone likes it. When you choose “Next sign”, and each time an AI-made sign appears, we send Anthropic the coarse picture, its four names, the names of the signs you have played and a year chosen from your estimated birth years. Your browser works out that estimate and neither stores nor sends it.",
    recipientsTitle: "Data recipients",
    cloudflare:
        "Cloudflare processes data on our behalf to host the service and store round and game data.",
    anthropic:
        "Anthropic processes the text from each round to select memes and write captions and, in Sign of the times, the coarse picture, the names and a year to guess the sign and draw the next one.",
    imgflip:
        "Imgflip and GIPHY deliver the meme images to your browser and receive your IP address when they do.",
    transfers:
        "These companies may process data outside the European Economic Area, including in the United States.",
    cookiesTitle: "Cookies",
    cookies:
        "The service uses no cookies, analytics or advertising. Your browser remembers the language, format and theme you select and your answer to the neurodivergence question and, in Sign of the times, your username, the games you played with the data needed to record them, and the next sign. The Chrome extension sends selected text for meme selection only when you choose Reply with a meme. Clear this site’s data to remove remembered choices.",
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

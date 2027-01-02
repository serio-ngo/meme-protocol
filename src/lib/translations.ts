import {
    ASCII_MEMES,
    BRAND_PAGE,
    DEFAULT_LANGUAGE,
    HOME_DESCRIPTIONS,
    LANGUAGES,
    ROUTES,
} from "./config.ts";
import { pl, plTerms } from "./translations.pl.ts";

export type Language = (typeof LANGUAGES)[number];

export const localPath = (language: Language, path: string) =>
    language === DEFAULT_LANGUAGE ? path : `/${language}${path === "/" ? "" : path}`;

export const sitePages = (site: URL | string) =>
    LANGUAGES.flatMap((language) => {
        const { home, asciiPage, times, flow } = COPY[language];
        const pages: [path: string, title: string, about?: string][] = [
            ["/", home, HOME_DESCRIPTIONS[language]],
            [ROUTES.ascii, asciiPage.title, asciiPage.description],
            [ROUTES.times, times.title, times.description],
            [ROUTES.terms, TERMS[language].title],
            [ROUTES.stats, flow.stats],
        ];
        return pages.map(([path, title, about]) => ({
            url: new URL(localPath(language, path), site).href,
            title,
            about,
        }));
    });

export const siteUrls = (site: URL | string) => sitePages(site).map(({ url }) => url);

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
        when: "In which year?",
        peak: "When was it most popular?",
        choose: "This one",
        was: "It was",
        you: "You",
        like: "Like",
        user: "Username",
        consent:
            "By choosing “Add to the board”, you agree that the foundation Fundacja „SERIO” shows your username with your score on the board of the day, also after later games. To withdraw, choose “Delete username”; it leaves today’s board tomorrow.",
        save: "Add to the board",
        stop: "Delete username",
        best: "Best today",
        born: "Born",
        next: "Next sign",
        know: "I know!",
        sharpen: "Sharpen: −{points} pts",
        share: "Share the result",
        shared: "Sign of the times, day {day}: {points}/100. Sharpened: {sharpened}. Years off: {off}.",
        tomorrow: "A new sign comes tomorrow.",
        run: "Right in a row",
        record: "Record",
    },
    life: {
        title: "Sign of life",
        fades: "This picture is slowly fading. It stays until {date}.",
        give: "Give a sign of life",
        thanks: "Thank you. It stays until {date}. You can give another sign tomorrow.",
    },
    hero: ["Say", "it with", "a meme"],
    skip: "Skip to content",
    theme: "Dark theme",
    profile: "Profile",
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
            "By choosing an answer, you agree that the foundation Fundacja „SERIO” stores it for research with the results of this and later rounds of memes and the game and with signs of life. To withdraw, choose “Delete answer”.",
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
    description: `${BRAND_PAGE.name} terms of use.`,
    effective: "Effective 3 January 2027.",
    providerTitle: "Service provider and data controller",
    provider: "Fundacja „SERIO”, ul. Stanisława Lema 2C/57, 80-126 Gdańsk, Poland,",
    serviceTitle: "Service",
    service:
        "The service picks memes for a text or a mood, turns images and video into ASCII and offers the game Sign of the times and Sign of life, a picture that visitors keep from fading. You need a browser with JavaScript. The contract lasts from when you start using the service until you stop. You must not submit unlawful content. Send a complaint to the email address above; we reply within 14 days.",
    dataTitle: "Personal data",
    purposes: [
        "Text and mood: AI picks memes. Game data: picking the next sign, without AI (Art. 6(1)(b) GDPR).",
        "Results, including signs of life: research on how people and AI understand memes and signs (Art. 6(1)(f) GDPR).",
        "Answer about neurodivergence: the same research, with consent (Art. 6(1)(a) and Art. 9(2)(a) GDPR).",
        "Username with score: the public board of the day, with consent (Art. 6(1)(a) GDPR).",
        "IP address: protection against too many requests (Art. 6(1)(f) GDPR).",
        "Traffic and ad performance measurement in Google Analytics and Google Ads: with consent (Art. 6(1)(a) GDPR).",
        "Cloud profile after signing in with Google, including the answer about neurodivergence: with consent (Art. 6(1)(a) and Art. 9(2)(a) GDPR).",
    ],
    recipients:
        "Recipients: Cloudflare (hosting), Anthropic (AI), Google (sign-in and, with consent, measurement) and, with memes, Imgflip and GIPHY (IP address).",
    transfers:
        "Data may go to the USA: to Cloudflare, GIPHY and Google under a European Commission decision (Data Privacy Framework), to Anthropic under standard contractual clauses, to Imgflip without such a decision, because otherwise we cannot show memes (Art. 49(1)(b) GDPR). Agreements:",
    storage:
        "We delete the username from the board the first time anyone opens the game on a later day. We keep results and answers without a time limit. We delete the cloud profile when you choose “Delete profile” while signed in or after 24 months without a visit. From your Google account we store only an encrypted hash of the identifier, without your name or email address. We do not store your text or IP address; Anthropic deletes the text within 30 days,",
    exceptions: "with exceptions",
    objection: "You can object to processing based on Art. 6(1)(f) GDPR.",
    rights: "You can request access to your data, its rectification, erasure, restriction and portability, withdraw consent (without effect on earlier processing) and complain to the President of the Personal Data Protection Office (Prezes Urzędu Ochrony Danych Osobowych).",
    voluntary: "Providing data is voluntary, but without a text or a mood we cannot pick memes.",
    device: "Your browser stores your settings, answer, username, cookie choice and the history of your actions in the service to use them on later visits. After you sign in it also stores a session cookie (up to 180 days) and, if you consent to measurement, Google cookies: _ga (up to 2 years) and _gcl (up to 90 days). You can withdraw consent to measurement with the “Cookies” button in the footer. To delete the rest, clear this site’s data in your browser.",
};

export const COPY: Record<Language, typeof en> = { en, pl };
export const TERMS: Record<Language, typeof enTerms> = { en: enTerms, pl: plTerms };
export type FlowCopy = typeof en.flow;

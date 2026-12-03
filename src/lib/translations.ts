import { CONFIG, DEFAULT_LANGUAGE, LANGUAGES, type Mode } from "./config.ts";

export type Language = (typeof LANGUAGES)[number];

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
            label: "Decline warmly",
            text: "Thanks for inviting me, but I can't make it today. I'd love to join next time!",
        },
        pl: {
            label: "Odmów ciepło",
            text: "Dzięki za zaproszenie, ale dziś nie dam rady. Następnym razem chętnie!",
        },
    },
    {
        id: "done-early",
        mode: "intent",
        en: { label: "Share a win", text: "I submitted the project ahead of schedule!" },
        pl: { label: "Pochwal się", text: "Projekt oddany przed terminem!" },
    },
    {
        id: "meeting-email",
        mode: "reply",
        en: {
            label: "A meeting instead of an email",
            text: "Could this meeting have been an email?",
            reaction: "I want to agree with a wink.",
        },
        pl: {
            label: "Spotkanie zamiast maila",
            text: "Czy to spotkanie nie mogło być mailem?",
            reaction: "Chcę się zgodzić z przymrużeniem oka.",
        },
    },
    {
        id: "monday-again",
        mode: "reply",
        en: {
            label: "Monday again",
            text: "Tomorrow is Monday again…",
            reaction: "I want to cheer them up with a joke.",
        },
        pl: {
            label: "Znowu poniedziałek",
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
    description: "Type what you want to say. Pick a meme and see which one AI chose.",
    intent: "Turn intent into a meme",
    reply: "Reply with a meme",
    skip: "Skip to content",
    foundation: "SERIO Foundation",
    source: "Source code",
    flow: {
        mode: "Mode",
        intent: "Intent",
        reply: "Reply",
        examples: "Examples",
        incomingLabel: "Message you received",
        intentLabel: "What do you want to say?",
        textHint: `Up to ${CONFIG.TEXT_MAX} characters.`,
        reactionLabel: "How do you want to react? (optional)",
        reactionHint: `Up to ${CONFIG.REACTION_MAX} characters.`,
        submit: `Show ${CONFIG.OPTIONS} memes`,
        searching: "Finding memes…",
        javascript: "Enable JavaScript to find and copy an image.",
        imageRights: "Image sources and rights",
        copyImage: "Copy image",
        none: "None of these memes",
        retryChoice: "Try again",
        fresh: "Show new memes",
        humanPick: "Your choice",
        aiPick: "AI's choice",
        download: "Download image",
        edit: "Edit text",
        again: "Start again",
        atypical: "Are you neurodivergent?",
        yes: "Yes",
        no: "No",
        unknown: "I don't know",
        researchConsent: "Your answer is optional and anonymous.",
        researchLink: "How we use it",
        textRequired: "Enter a message.",
        textTooLong: `The message can be at most ${CONFIG.TEXT_MAX} characters.`,
        reactionTooLong: `The reaction can be at most ${CONFIG.REACTION_MAX} characters.`,
        unexpected: "Something went wrong. Try again.",
        network: "Check your internet connection and try again.",
        copied: "Image copied. Paste it into your messaging app.",
        copyFailed: "Couldn't copy the image. Try again or download it.",
        expired: "This round expired. Your text is saved.",
        choiceFailed: "Couldn't save your pick. Try again.",
        picked: "You chose a meme",
        noneFit: "None of the memes fit",
        random: "These memes were chosen at random. No AI pick is available.",
        match: "You and AI chose the same meme!",
        mismatch: "AI chose a different meme.",
        skipped: "The AI pick is marked on the image.",
        researchThanks: "Thanks for answering.",
        researchFailed: "Couldn't save your answer.",
    },
    errors: {
        missing: "Not found.",
        method: "Method not allowed.",
        bodyTooLong: "Too much text.",
        invalid: "Invalid request.",
        rateLimit: "Too many attempts. Wait a minute and try again.",
        unavailable: "Memes are temporarily unavailable. Try again shortly.",
        mode: "Unknown mode.",
        example: "Invalid example.",
        expired: "This round expired. Show the memes again.",
        choice: "Invalid choice.",
        conflict: "A choice has already been saved for this round.",
    },
    terms: {
        title: "Terms of use",
        description: "Meme Protocol terms of use, image sources and data.",
        effective: "Effective 2 December 2026.",
        publisherTitle: "Publisher and contact",
        publisher:
            "Meme Protocol is published by Fundacja Serio, ul. Lema 2C/57, 80-126 Gdańsk, KRS 0001260622, NIP 5833576778, REGON 545486785. Contact us at",
        serviceTitle: "What the service does",
        service:
            "Enter what you want to say or a message you want to reply to. The service shows four memes. Copy your choice and send it in your messaging app. You can use the service without an account.",
        imagesTitle: "Image sources and rights",
        images: "We record the source of each image. Copying an image does not grant any additional rights to use it. If you hold the rights to an image and want it removed, write to",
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
        cloudflare:
            "Cloudflare processes data on our behalf to host the service and store round data.",
        anthropic: "Anthropic processes the text from each round to select memes.",
        transfers:
            "Both companies may process data outside the European Economic Area, including in the United States.",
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
    },
};

const pl: typeof en = {
    home: "Powiedz to memem",
    description: "Wpisz, co chcesz przekazać. Wybierz mem i sprawdź, który wybrała AI.",
    intent: "Intencja → mem",
    reply: "Odpowiedz memem",
    skip: "Przejdź do treści",
    foundation: "Fundacja SERIO",
    source: "Kod źródłowy",
    flow: {
        mode: "Tryb",
        intent: "Intencja",
        reply: "Odpowiedź",
        examples: "Przykłady",
        incomingLabel: "Wiadomość, którą dostajesz",
        intentLabel: "Co chcesz przekazać?",
        textHint: `Do ${CONFIG.TEXT_MAX} znaków.`,
        reactionLabel: "Jak chcesz zareagować? (nieobowiązkowe)",
        reactionHint: `Do ${CONFIG.REACTION_MAX} znaków.`,
        submit: `Pokaż ${CONFIG.OPTIONS} memy`,
        searching: "Szukam memów…",
        javascript: "Włącz JavaScript, aby dobrać i skopiować obraz.",
        imageRights: "Źródła i prawa do obrazów",
        copyImage: "Skopiuj obraz",
        none: "Żaden z tych memów",
        retryChoice: "Spróbuj ponownie",
        fresh: "Pokaż nowe memy",
        humanPick: "Twój wybór",
        aiPick: "Wybór AI",
        download: "Pobierz obraz",
        edit: "Zmień tekst",
        again: "Jeszcze raz",
        atypical: "Czy jesteś osobą neuroatypową?",
        yes: "Tak",
        no: "Nie",
        unknown: "Nie wiem",
        researchConsent: "Odpowiedź jest dobrowolna i anonimowa.",
        researchLink: "Do czego jej używamy",
        textRequired: "Wpisz wiadomość.",
        textTooLong: `Wiadomość może mieć najwyżej ${CONFIG.TEXT_MAX} znaków.`,
        reactionTooLong: `Reakcja może mieć najwyżej ${CONFIG.REACTION_MAX} znaków.`,
        unexpected: "Coś poszło nie tak. Spróbuj ponownie.",
        network: "Sprawdź połączenie z internetem i spróbuj ponownie.",
        copied: "Skopiowano obraz. Wklej go w komunikatorze.",
        copyFailed: "Nie udało się skopiować obrazu. Spróbuj ponownie albo pobierz obraz.",
        expired: "Ta runda wygasła. Twój tekst jest zachowany.",
        choiceFailed: "Nie udało się zapisać wyboru. Spróbuj ponownie.",
        picked: "Wybrany mem",
        noneFit: "Żaden nie pasował",
        random: "Te memy zostały wybrane losowo. Wybór AI jest niedostępny.",
        match: "Wybraliście ten sam mem!",
        mismatch: "AI wybrało inny mem.",
        skipped: "Wybór AI jest oznaczony na obrazie.",
        researchThanks: "Dziękujemy za odpowiedź.",
        researchFailed: "Nie udało się zapisać odpowiedzi.",
    },
    errors: {
        missing: "Nie znaleziono.",
        method: "Niedozwolona metoda.",
        bodyTooLong: "Za dużo tekstu.",
        invalid: "Nieprawidłowe dane.",
        rateLimit: "Za dużo prób naraz. Odczekaj minutę i spróbuj ponownie.",
        unavailable: "Memy są chwilowo niedostępne. Spróbuj za chwilę.",
        mode: "Nieznany tryb.",
        example: "Nieprawidłowy przykład.",
        expired: "Ta runda wygasła. Pokaż memy jeszcze raz.",
        choice: "Nieprawidłowy wybór.",
        conflict: "Wybór w tej rundzie został już zapisany.",
    },
    terms: {
        title: "Regulamin",
        description: "Zasady korzystania z Meme Protocol, pochodzenie memów i dane.",
        effective: "Obowiązuje od 2 grudnia 2026 r.",
        publisherTitle: "Wydawca i kontakt",
        publisher:
            "Serwis Meme Protocol wydaje Fundacja Serio, ul. Lema 2C/57, 80-126 Gdańsk, KRS 0001260622, NIP 5833576778, REGON 545486785. Kontakt:",
        serviceTitle: "Co robi serwis",
        service:
            "Wpisujesz, co chcesz przekazać, albo wiadomość, na którą chcesz odpowiedzieć. Serwis pokazuje cztery memy. Wybrany mem kopiujesz do schowka i wysyłasz w swoim komunikatorze. Nie trzeba zakładać konta.",
        imagesTitle: "Źródła i prawa do obrazów",
        images: "Zapisujemy źródła obrazów. Skopiowanie obrazu nie nadaje dodatkowych praw do jego użycia. Jeśli masz prawa do obrazu i nie chcesz, żeby tu był, napisz na",
        takedown: "Usuniemy go.",
        textTitle: "Twój tekst",
        textBeforeLink:
            "Żeby dobrać memy, serwer wysyła Twój tekst do firmy Anthropic, która dobiera cztery obrazy z naszego katalogu. Anthropic przechowuje dane na zasadach ze swojej",
        retention: "polityki przechowywania danych",
        textAfterLink:
            "My nie zapisujemy Twojego tekstu. Nie wpisuj danych osobowych ani poufnych informacji.",
        researchTitle: "Co zapisujemy",
        research:
            "Przy każdej rundzie zapisujemy: tryb, użyty przykład (jeśli go wybrano), pokazane memy i ich kolejność, wybór AI, Twój wybór, czas oraz dane techniczne: wersję modelu i instrukcji oraz powód, dla którego memy były losowe. Nie zapisujemy adresu IP ani identyfikatora osoby. Na końcu możesz odpowiedzieć, czy jesteś osobą neuroatypową. Odpowiedź jest dobrowolna: kliknięcie przycisku oznacza zgodę na zapisanie jej razem z rundą. Używamy tych danych do zbiorczych statystyk o tym, jak ludzie i AI rozumieją memy. Nie da się ich powiązać z Tobą, dlatego nie możemy ich później wskazać ani usunąć na prośbę.",
        recipientsTitle: "Odbiorcy danych",
        cloudflare:
            "Cloudflare przetwarza dane w naszym imieniu: hosting serwisu i przechowywanie danych rund.",
        anthropic: "Anthropic przetwarza tekst rundy, żeby dobrać memy.",
        transfers:
            "Obie firmy mogą przetwarzać dane poza Europejskim Obszarem Gospodarczym, w tym w USA.",
        cookiesTitle: "Ciasteczka",
        cookies:
            "Serwis nie używa ciasteczek, analityki ani reklam. Szkic tekstu zostaje tylko w Twojej przeglądarce, do zamknięcia karty.",
        availabilityTitle: "Dostępność serwisu",
        availability:
            "Serwis działa bez gwarancji. Gdy dobór memów jest niedostępny, pokazujemy cztery losowe memy i mówimy o tym.",
        licencesTitle: "Licencje",
        licences: "Kod jest na licencji MIT. Prawa do obrazów należą do ich autorów.",
        changesTitle: "Zmiany regulaminu",
        changes: "Zmiany ogłaszamy na tej stronie z nową datą.",
    },
};

export const COPY = { en, pl };
export type FlowCopy = typeof en.flow;

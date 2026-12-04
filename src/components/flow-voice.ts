export type VoiceError =
    | "aborted"
    | "no-speech"
    | "audio-capture"
    | "language-not-supported"
    | "network"
    | "not-allowed"
    | "phrases-not-supported"
    | "service-not-allowed";

type Recognizer = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start: () => void;
    stop: () => void;
    onresult:
        | ((e: {
              results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
          }) => void)
        | null;
    onerror: ((e: { error: VoiceError }) => void) | null;
    onend: (() => void) | null;
};

type Speech = {
    SpeechRecognition?: new () => Recognizer;
    webkitSpeechRecognition?: new () => Recognizer;
};

const engine = () =>
    (globalThis as Speech).SpeechRecognition ?? (globalThis as Speech).webkitSpeechRecognition;

export const hasStt = (): boolean => engine() !== undefined;

const bcp47 = (code: string): string => {
    const wide = new Intl.Locale(code).maximize();
    return wide.region ? `${wide.language}-${wide.region}` : wide.language;
};

const TERMINAL: Record<VoiceError, boolean> = {
    aborted: false,
    "no-speech": false,
    "audio-capture": true,
    "language-not-supported": true,
    network: true,
    "not-allowed": true,
    "phrases-not-supported": true,
    "service-not-allowed": true,
};

export const DENIED: ReadonlySet<VoiceError> = new Set(["not-allowed", "service-not-allowed"]);

const RESTARTS = 20;

const plain = (word: string): string =>
    word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

const splitWords = (text: string): string[] => text.split(/\s+/).filter((word) => word.length > 0);

const sameWord = (a: string, b: string): boolean => {
    const x = plain(a);
    const y = plain(b);
    if (x.length === 0 || y.length === 0) return a === b;
    return x === y;
};

const matches = (base: readonly string[], at: number, add: readonly string[]): boolean =>
    add.every((w, j) => {
        const b = base[at + j];
        return b !== undefined && sameWord(b, w);
    });

const contained = (base: readonly string[], add: readonly string[]): boolean =>
    add.length > 0 && base.some((_, i) => i + add.length <= base.length && matches(base, i, add));

const tailOverlap = (base: readonly string[], add: readonly string[]): number => {
    for (let k = Math.min(base.length, add.length); k > 0; k -= 1)
        if (matches(base, base.length - k, add.slice(0, k))) return k;
    return 0;
};

export const stitch = (parts: readonly string[]): string => {
    let out: string[] = [];
    for (const part of parts) {
        const add = splitWords(part);
        if (add.length === 0) continue;
        if (contained(out, add)) continue;
        out = [...out, ...add.slice(tailOverlap(out, add))];
    }
    return out.join(" ");
};

let session: Recognizer | null = null;
let wanted = false;
let left = 0;

export function listen(
    code: string,
    onText: (text: string) => void,
    onStop: () => void,
    onFail: (reason: VoiceError) => void,
): void {
    const Engine = engine();
    if (!Engine || session) return;
    wanted = true;
    left = RESTARTS;
    let committed = "";
    let failed = false;

    const open = (Make: new () => Recognizer): void => {
        const ear = new Make();
        ear.lang = bcp47(code);
        ear.continuous = true;
        ear.interimResults = true;
        let heard: string[] = [];
        ear.onresult = (e) => {
            const finals: string[] = [];
            const live: string[] = [];
            for (let i = 0; i < e.results.length; i += 1) {
                const result = e.results[i];
                const alt = result?.[0];
                if (!result || !alt) continue;
                if (result.isFinal) finals.push(alt.transcript);
                else live.push(alt.transcript);
            }
            heard = finals;
            onText(stitch([committed, ...finals, ...live]));
        };
        ear.onerror = (e) => {
            if (!TERMINAL[e.error]) return;
            failed = true;
            wanted = false;
            session = null;
            onFail(e.error);
        };
        ear.onend = () => {
            committed = stitch([committed, ...heard]);
            session = null;
            if (failed) return;
            if (wanted && left > 0) {
                left -= 1;
                open(Make);
                return;
            }
            wanted = false;
            onStop();
        };
        session = ear;
        try {
            ear.start();
        } catch {
            failed = true;
            wanted = false;
            session = null;
            onFail("aborted");
        }
    };

    open(Engine);
}

export function stopListening(): void {
    wanted = false;
    session?.stop();
}

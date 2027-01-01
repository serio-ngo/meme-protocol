import {
    HISTORY_MAX,
    PREF,
    RETIRED_PREFS,
    type ACTIVITY,
    type MediaFilter,
    type SetType,
} from "./config.ts";
import { remember, restore } from "./preferences.ts";
import type { Game } from "./score.ts";

const CLICKS = ["copyImage", "copyLink", "downloadStarted", "nativeShareCompleted"] as const;

type Entry =
    | { what: "search"; media: MediaFilter; from: "text" | "mood" | "example" }
    | { what: "pick"; media: MediaFilter; set: SetType; same: boolean | null }
    | { what: (typeof CLICKS)[number]; media: MediaFilter }
    | ({ what: "game" } & Game)
    | { what: "like"; name: string }
    | { what: "convert"; kind: "image" | "gif" | "video" }
    | { what: "life"; name: string; day: number };
type Profile = {
    user: string;
    answer: string | null;
    changed: number;
    log: (Entry & { at: number })[];
};

export const profile = () =>
    restore<Profile>(PREF.profile, { user: "", answer: null, changed: 0, log: [] });

const write = (next: Profile) => remember(PREF.profile, JSON.stringify(next));

export const change = (to: Partial<Pick<Profile, "user" | "answer">>) =>
    write({ ...profile(), ...to, changed: Date.now() });

export function record(entry: Entry) {
    const old = profile();
    write({ ...old, log: [...old.log, { at: Date.now(), ...entry }].slice(-HISTORY_MAX) });
}

export const games = () => profile().log.filter((entry) => entry.what === "game");

export function clicked(bit: keyof typeof ACTIVITY, media: MediaFilter) {
    const what = CLICKS.find((click) => click === bit);
    if (what) record({ what, media });
}

const {
    user = "",
    games: played = [],
    ...times
} = restore<{ user?: string; games?: Game[] }>(PREF.times, {});
if ((user || played.length) && localStorage.getItem(PREF.profile) === null) {
    const at = Date.now();
    const moved = write({
        user,
        answer: null,
        changed: user ? at : 0,
        log: played.slice(-HISTORY_MAX).map((game) => ({ at, what: "game", ...game })),
    });
    if (moved) remember(PREF.times, JSON.stringify(times));
}
for (const key of RETIRED_PREFS) remember(key, null);

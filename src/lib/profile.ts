import type { InferOutput } from "valibot";
import {
    CLICKS,
    HISTORY_MAX,
    PREF,
    RETIRED_PREFS,
    type ACTIVITY,
    type MediaFilter,
} from "./config.ts";
import { remember, restore } from "./preferences.ts";
import type { Profile as ProfileSchema } from "./schema.ts";
import type { Game } from "./score.ts";

export type Profile = InferOutput<typeof ProfileSchema>;
export type Logged = Profile["log"][number];
type Bare<T> = T extends unknown ? Omit<T, "at"> : never;
export type Entry = Bare<Logged>;

declare global {
    interface Window {
        measure?: (entry: Entry) => void;
    }
}

export const profile = () =>
    restore<Profile>(PREF.profile, { user: "", answer: null, changed: 0, log: [] });

export const write = (next: Profile) => remember(PREF.profile, JSON.stringify(next));

const answeredAt = ({ answered, changed }: Profile) => answered ?? changed;

export function change(to: Pick<Profile, "user"> | Pick<Profile, "answer">) {
    const old = profile();
    const now = Date.now();
    return write(
        "answer" in to
            ? { ...old, ...to, answered: now }
            : { ...old, ...to, changed: now, answered: answeredAt(old) },
    );
}

function trim(log: Logged[]) {
    let extra = log.length - HISTORY_MAX;
    return log.filter((entry) => entry.what === "game" || extra-- <= 0).slice(-HISTORY_MAX);
}

export function record(entry: Entry) {
    const old = profile();
    write({ ...old, log: trim([...old.log, { at: Date.now(), ...entry }]) });
    window.measure?.(entry);
}

export function merge(a: Profile, b: Profile): Profile {
    const key = (entry: Logged) =>
        [entry.at, entry.what, "name" in entry ? entry.name : ""].join("\n");
    const log = new Map([...a.log, ...b.log].map((entry) => [key(entry), entry]));
    const { user, changed } = b.changed > a.changed ? b : a;
    const last = answeredAt(b) > answeredAt(a) ? b : a;
    return {
        user,
        changed,
        answer: last.answer,
        answered: answeredAt(last),
        log: trim([...log.values()].sort((x, y) => x.at - y.at)),
    };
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
        answered: 0,
        log: played.slice(-HISTORY_MAX).map((game) => ({ at, what: "game", ...game })),
    });
    if (moved) remember(PREF.times, JSON.stringify(times));
}
for (const key of RETIRED_PREFS) remember(key, null);

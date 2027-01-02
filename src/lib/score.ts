import { CONFIG, SIGN } from "./config.ts";
import type { Entry } from "./profile.ts";

export type Game = Omit<Extract<Entry, { what: "game" }>, "what">;
type Answered = Pick<Game, "from" | "to" | "hit" | "off">[];

export const names = (text: readonly string[]) =>
    text
        .slice(0, CONFIG.OPTIONS)
        .map((name, i): [number, string] => [i, name])
        .sort(([, a], [, b]) => a.localeCompare(b, "pl"));

export const score = (pick: number, off: number, width: number, sharpened = 0) =>
    Math.max(
        0,
        (pick ? 0 : SIGN.points.name) +
            Math.max(
                0,
                Math.round(
                    SIGN.points.years - Math.min(SIGN.points.off, SIGN.points.years / width) * off,
                ),
            ) -
            sharpened * SIGN.points.sharpen,
    );

export function born(games: Answered): [number, number] {
    const { years, share, known: k, name, exact } = SIGN.born;
    const logs = Array.from({ length: years[1] - years[0] + 1 }, (_, i) =>
        games.reduce((sum, g) => {
            const age = (g.from + g.to) / 2 - years[0] - i;
            const known = Math.max(
                k.least,
                Math.min(1, (age - k.from) / k.grow, 1 - (age - k.full) / k.fade),
            );
            const hit = name[0] + name[1] * known;
            const near = exact[0] + exact[1] * known;
            return sum + Math.log(g.hit ? hit : 1 - hit) + Math.log(g.off ? 1 - near : near);
        }, 0),
    );
    const top = Math.max(...logs);
    const weights = logs.map((log) => Math.exp(log - top));
    const need = share * weights.reduce((a, b) => a + b);
    let best = [0, weights.length - 1] as [number, number];
    for (let first = 0; first < weights.length; first++) {
        let sum = 0;
        for (let last = first; last < weights.length; last++) {
            sum += weights[last]!;
            if (sum < need) continue;
            if (last - first < best[1] - best[0]) best = [first, last];
            break;
        }
    }
    return [years[0] + best[0], years[0] + best[1]];
}

export function nextYear(games: Answered) {
    const [first, last] = born(games);
    const year = Math.round((first + last) / 2) + SIGN.born.ahead;
    return Math.min(SIGN.years[1], Math.max(SIGN.years[0], year));
}

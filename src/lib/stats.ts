import { STATS_GROUPS, SERVER } from "./config.ts";

export type Group = { atypical: string; n: number; eligible: number; differ: number };
export type Count = { rounds: number; same: number; different: number };

const share = (part: number, whole: number) =>
    whole < SERVER.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole);

export const dateOf = (now: number) =>
    Date.parse(new Intl.DateTimeFormat("sv-SE", { timeZone: SERVER.SIGN.timeZone }).format(now));

export function groups(results: Group[]) {
    const count = (key: string): Count => {
        const g = results.find((r) => (r.atypical || "skipped") === key);
        return {
            rounds: g?.n ?? 0,
            same: (g?.eligible ?? 0) - (g?.differ ?? 0),
            different: g?.differ ?? 0,
        };
    };
    return Object.fromEntries(STATS_GROUPS.map((k) => [k, count(k)])) as Record<
        (typeof STATS_GROUPS)[number],
        Count
    >;
}

export async function stats(db: D1Database) {
    const { results } = await db
        .prepare(
            "SELECT atypical, SUM(n) n, SUM(eligible) eligible, SUM(differ) differ FROM stats WHERE media NOT IN ('times', 'life') GROUP BY atypical",
        )
        .all<Group>();
    const sum = (groups: Group[], key: "n" | "eligible" | "differ") =>
        groups.reduce((total, g) => total + g[key], 0);
    return {
        rounds: sum(results, "n"),
        votes: sum(
            results.filter((g) => g.atypical !== ""),
            "n",
        ),
        different: share(sum(results, "differ"), sum(results, "eligible")),
        groups: groups(results),
    };
}

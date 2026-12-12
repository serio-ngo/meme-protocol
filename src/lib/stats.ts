import { MEDIA_FILTERS, SERVER, STATS_GROUPS, type MediaFilter } from "./config.ts";

type Group = { media: string; atypical: string; n: number; eligible: number; differ: number };
export type Count = { rounds: number; same: number; different: number };

const share = (part: number, whole: number) =>
    whole < SERVER.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole);

function summary(results: Group[]) {
    const sum = (groups: Group[], key: "n" | "eligible" | "differ") =>
        groups.reduce((total, g) => total + g[key], 0);
    const count = (key: string): Count => {
        const g = results.filter((r) => (r.atypical || "skipped") === key);
        return {
            rounds: sum(g, "n"),
            same: sum(g, "eligible") - sum(g, "differ"),
            different: sum(g, "differ"),
        };
    };
    return {
        rounds: sum(results, "n"),
        votes: sum(
            results.filter((g) => g.atypical !== ""),
            "n",
        ),
        different: share(sum(results, "differ"), sum(results, "eligible")),
        groups: Object.fromEntries(STATS_GROUPS.map((k) => [k, count(k)])) as Record<
            (typeof STATS_GROUPS)[number],
            Count
        >,
    };
}

export async function stats(db: D1Database) {
    const { results } = await db
        .prepare("SELECT media, atypical, n, eligible, differ FROM stats")
        .all<Group>();
    return {
        ...summary(results),
        modes: Object.fromEntries(
            MEDIA_FILTERS.map((m) => [m, summary(results.filter((r) => r.media === m))]),
        ) as Record<MediaFilter, ReturnType<typeof summary>>,
    };
}

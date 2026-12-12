import { ACTIVITY, MEDIA_FILTERS, SERVER, STATS_GROUPS, type MediaFilter } from "./config.ts";

type Row = { media: string; atypical: string; metric: string; value: number };
type Group = (typeof STATS_GROUPS)[number];
export type Count = { rounds: number; same: number; different: number };

const share = (part: number, whole: number) =>
    whole < SERVER.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole);

function tally(rows: Row[]) {
    const sum = (metric: string, group?: Group) =>
        rows.reduce(
            (total, r) =>
                r.metric === metric && (!group || (r.atypical || "skipped") === group)
                    ? total + r.value
                    : total,
            0,
        );
    const groups = Object.fromEntries(
        STATS_GROUPS.map((g) => {
            const differ = sum("differ", g);
            return [
                g,
                { rounds: sum("rounds", g), same: sum("eligible", g) - differ, different: differ },
            ];
        }),
    ) as Record<Group, Count>;
    const rounds = sum("rounds");
    return {
        rounds,
        votes: rounds - groups.skipped.rounds,
        different: share(sum("differ"), sum("eligible")),
        groups,
        actions: Object.fromEntries(
            Object.entries(ACTIVITY).map(([name, bit]) => [name, sum(`action_${bit}`)]),
        ) as Record<keyof typeof ACTIVITY, number>,
    };
}

export async function stats(db: D1Database) {
    const { results } = await db
        .prepare("SELECT media, atypical, metric, value FROM tallies")
        .all<Row>();
    return {
        ...tally(results),
        modes: Object.fromEntries(
            MEDIA_FILTERS.map((m) => [m, tally(results.filter((r) => r.media === m))]),
        ) as Record<MediaFilter, ReturnType<typeof tally>>,
    };
}

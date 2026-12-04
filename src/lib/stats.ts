import { CONFIG } from "./config.ts";

type Answer = (typeof CONFIG.ATYPICAL)[number];
type Group = { atypical: Answer | null; n: number; eligible: number; differ: number };

const share = (part: number, whole: number) =>
    whole < CONFIG.STATS_MIN_ROUNDS ? null : Math.round((100 * part) / whole);

export async function stats(db: D1Database) {
    const { results } = await db
        .prepare(
            "SELECT atypical, COUNT(*) AS n, COALESCE(SUM(picked), 0) AS eligible, COALESCE(SUM(picked AND human_pick <> ai_pick), 0) AS differ FROM (SELECT atypical, human_pick, ai_pick, ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none' AS picked FROM rounds) GROUP BY atypical",
        )
        .all<Group>();
    const sum = (groups: Group[], key: "n" | "eligible" | "differ") =>
        groups.reduce((total, g) => total + g[key], 0);
    const votes = results.filter((g) => g.atypical !== null);
    const by = (f: (g: Group | undefined) => number | null) =>
        Object.fromEntries(
            CONFIG.ATYPICAL.map((a) => [a, f(results.find((g) => g.atypical === a))]),
        ) as Record<Answer, number | null>;
    return {
        rounds: sum(results, "n"),
        votes: sum(votes, "n"),
        answers: by((g) => share(g?.n ?? 0, sum(votes, "n"))),
        different: share(sum(results, "differ"), sum(results, "eligible")),
        differentBy: by((g) => share(g?.differ ?? 0, g?.eligible ?? 0)),
    };
}

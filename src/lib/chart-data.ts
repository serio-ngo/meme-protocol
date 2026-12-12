import { STATS_ACTIONS } from "./config.ts";
import type { stats } from "./stats.ts";
export type Stats = Awaited<ReturnType<typeof stats>>;
export type View = Pick<Stats, "rounds" | "groups" | "actions">;

export function chartData(
    data: View,
    lang: string,
    set: (id: string, value: string, style?: boolean) => void,
) {
    let compared = 0,
        same = 0;
    const groups = Object.entries(data.groups);
    for (const [, g] of groups) {
        compared += g.same + g.different;
        same += g.same;
    }
    for (const [group, g] of groups) {
        const n = g.same + g.different;
        const percent = n ? (100 * g.same) / n : 0;
        const share = compared ? n / compared : 0;
        set(group + "-point", `--position:${percent}%;--size:${Math.sqrt(share)}`, true);
        set(group + "-percent", n ? Math.round(percent) + "%" : "—");
        const roundedShare = Math.round(share * 100);
        set(
            group + "-share",
            !n
                ? ""
                : roundedShare === 0
                  ? "<1%"
                  : roundedShare === 100 && n < compared
                    ? ">99%"
                    : roundedShare + "%",
        );
    }
    set("stats-plot", `--overall:${compared ? (100 * same) / compared : -100}%`, true);
    set("stats-compared", compared.toLocaleString(lang));
    for (const action of Object.keys(STATS_ACTIONS) as (keyof typeof STATS_ACTIONS)[])
        set(
            action + "-action",
            data.rounds ? Math.round((100 * data.actions[action]) / data.rounds) + "%" : "—",
        );
}

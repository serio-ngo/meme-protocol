import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { TestContext } from "node:test";

export function d1(t: TestContext) {
    const raw = new DatabaseSync(":memory:");
    t.after(() => raw.close());
    for (const file of readdirSync("migrations").sort())
        raw.exec(readFileSync(`migrations/${file}`, "utf8"));
    const changes = () => Number(raw.prepare("SELECT total_changes() AS n").get()?.n);
    const rows = (sql: string, args: SQLInputValue[] = []) =>
        raw
            .prepare(sql)
            .all(...args)
            .map((r) => ({ ...r }));
    const prepare = (sql: string, args: SQLInputValue[] = []): unknown => ({
        bind: (...values: SQLInputValue[]) => prepare(sql, values),
        first: async () => rows(sql, args)[0] ?? null,
        all: async () => ({ results: rows(sql, args) }),
        run: async () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
        step: () => {
            const before = changes();
            const results = rows(sql, args);
            return { results, meta: { changes: changes() - before } };
        },
    });
    const batch = async (statements: { step: () => unknown }[]) => {
        raw.exec("BEGIN");
        try {
            const out = statements.map((s) => s.step());
            raw.exec("COMMIT");
            return out;
        } catch (e) {
            raw.exec("ROLLBACK");
            throw e;
        }
    };
    return { prepare, batch, changes, rows } as unknown as D1Database & {
        changes: () => number;
        rows: (sql: string) => Record<string, unknown>[];
    };
}

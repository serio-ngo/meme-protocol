import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [file, ...flags] = process.argv.slice(2);
const remote = flags.includes("--remote");
const preview = flags.includes("--preview");
if (!file || remote === flags.includes("--local")) {
    console.error("Usage: node scripts/import.mjs <catalogue.json> --local | --remote [--preview]");
    process.exit(1);
}

const MIMES = { "image/png": "png", "image/jpeg": "jpg" };
const FIELDS = ["asset_id", "keywords", "meaning", "alt", "source_url", "mime"];
const records = JSON.parse(readFileSync(file, "utf8"));
if (!Array.isArray(records)) throw new Error("Expected an array of catalogue records.");

const ids = new Set();
for (const r of records) {
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("Invalid catalogue record.");
    const bad = FIELDS.filter((f) => f === "keywords"
        ? !Array.isArray(r.keywords) || r.keywords.some((k) => typeof k !== "string" || !k.trim())
        : typeof r[f] !== "string" || !r[f].trim());
    for (const field of Object.keys(r)) if (!FIELDS.includes(field)) bad.push(field);
    if (!/^[a-z0-9-]+$/.test(r.asset_id ?? "")) bad.push("asset_id format");
    if (ids.has(r.asset_id)) bad.push("duplicate asset_id");
    if (r.asset_id === "none" || r.asset_id === "random") bad.push("reserved asset_id");
    if (!Object.hasOwn(MIMES, r.mime)) bad.push("mime");
    if (bad.length) throw new Error(`${r.asset_id}: invalid ${bad.join(", ")}`);
    ids.add(r.asset_id);
}

const images = join(dirname(file), "images");
const imagePath = (r) => join(images, `${r.asset_id}.${MIMES[r.mime]}`);
const missing = records.map(imagePath).filter((path) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    return !stat?.isFile() || !stat.size;
});
if (missing.length) {
    console.error(`Import requires existing image files. Missing or empty (${missing.length}), including ${missing[0]}.`);
    process.exit(1);
}

const UPSERT = `INSERT INTO assets (asset_id, keywords, meaning, alt, source_url, mime)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT(asset_id) DO UPDATE SET keywords = excluded.keywords, meaning = excluded.meaning, alt = excluded.alt, source_url = excluded.source_url, mime = excluded.mime`;
const values = (r) => [r.asset_id, JSON.stringify(r.keywords), r.meaning, r.alt, r.source_url, r.mime];
const seedMime = new Map(records.map((r) => [r.asset_id, r.mime]));
const stale = (rows) => rows.filter((row) => seedMime.get(row.asset_id) !== row.mime).map((row) => `${row.asset_id}.${MIMES[row.mime] ?? "jpg"}`);
if (remote) {
    let config = "wrangler.jsonc";
    const base = JSON.parse(readFileSync(config, "utf8"));
    const target = preview ? base.previews : base;
    if (preview) {
        const d1 = base.previews.d1_databases.map((d) => ({ ...d, migrations_dir: "../migrations" }));
        mkdirSync(".wrangler", { recursive: true });
        config = ".wrangler/preview.json";
        writeFileSync(config, JSON.stringify({ ...base, $schema: undefined, d1_databases: d1, r2_buckets: base.previews.r2_buckets }));
    }
    const db = target.d1_databases[0].database_name;
    const bucket = target.r2_buckets[0].bucket_name;
    const win = process.platform === "win32";
    const quote = (s) => (win ? `"${s}"` : s);
    const run = (args, options) => execFileSync("npx", ["wrangler", ...args.map(quote), "-c", config], { shell: win, ...options });
    const wrangler = (...args) => run(args, { stdio: "inherit" });
    wrangler("d1", "migrations", "apply", db, "--remote");
    const select = "SELECT asset_id, mime FROM assets";
    const listed = run(["d1", "execute", db, "--remote", "--json", "--command", select], { encoding: "utf8" });
    const rows = JSON.parse(listed)[0].results;
    const removed = stale(rows);
    const stored = new Set(rows.map((row) => `${row.asset_id}.${row.mime}`));
    const lit = (v) => `'${v.replaceAll("'", "''")}'`;
    const sql = records.map((r) => {
        const vals = values(r).map(lit);
        return UPSERT.replace(/\?/g, () => vals.shift()) + ";";
    });
    sql.push(`DELETE FROM assets WHERE asset_id NOT IN (${[...ids].map(lit).join(", ")});`);
    mkdirSync(".wrangler", { recursive: true });
    writeFileSync(".wrangler/import.sql", sql.join("\n"));
    for (const r of records.filter((r) => !stored.has(`${r.asset_id}.${r.mime}`)))
        wrangler("r2", "object", "put", `${bucket}/${r.asset_id}.${MIMES[r.mime]}`, "--remote", "--file", imagePath(r), "--content-type", r.mime);
    wrangler("d1", "execute", db, "--remote", "--file", ".wrangler/import.sql");
    for (const key of removed) wrangler("r2", "object", "delete", `${bucket}/${key}`, "--remote");
    console.log(`Imported ${records.length} records, removed ${removed.length}.`);
} else {
    const { getPlatformProxy } = await import("wrangler");
    const { env, dispose } = await getPlatformProxy({ configPath: "wrangler.jsonc", persist: { path: ".wrangler/state/v3" } });
    try {
        const migrations = readdirSync("migrations")
            .filter((name) => name.endsWith(".sql"))
            .sort()
            .flatMap((name) => readFileSync(join("migrations", name), "utf8").split(";"))
            .map((statement) => statement.trim())
            .filter(Boolean);
        await env.MEME_DB.batch(migrations.map((statement) => env.MEME_DB.prepare(statement)));
        const removed = stale((await env.MEME_DB.prepare("SELECT asset_id, mime FROM assets").all()).results);
        for (const r of records)
            await env.MEME_IMAGES.put(`${r.asset_id}.${MIMES[r.mime]}`, readFileSync(imagePath(r)), { httpMetadata: { contentType: r.mime } });
        await env.MEME_DB.batch([
            ...records.map((r) => env.MEME_DB.prepare(UPSERT).bind(...values(r))),
            env.MEME_DB.prepare("DELETE FROM assets WHERE asset_id NOT IN (SELECT value FROM json_each(?))").bind(JSON.stringify([...ids])),
        ]);
        if (removed.length) await env.MEME_IMAGES.delete(removed);
        const { n } = await env.MEME_DB.prepare("SELECT COUNT(*) AS n FROM assets").first();
        console.log(`Imported ${records.length} records locally, removed ${removed.length}; ${n} assets in the local catalogue.`);
    } finally {
        await dispose();
    }
}

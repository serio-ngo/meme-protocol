import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, MEDIA_KEY } from "../src/lib/config.ts";

const [file, ...flags] = process.argv.slice(2);
const remote = flags.includes("--remote");
const preview = flags.includes("--preview");
const ifEmpty = flags.includes("--if-empty");
if (!file || remote === flags.includes("--local") || (remote && ifEmpty)) {
    console.error(
        "Usage: node scripts/import.mjs <catalogue.json> --local [--if-empty] | --remote [--preview]",
    );
    process.exit(1);
}

const MIMES = { "image/png": "png", "image/jpeg": "jpg" };
const FIELDS = ["asset_id", "keywords", "meaning", "alt", "source_url", "mime"];
const records = JSON.parse(readFileSync(file, "utf8"));
if (!Array.isArray(records)) throw new Error("Expected an array of catalogue records.");
if (records.length < CONFIG.OPTIONS)
    throw new Error(`Catalogue requires at least ${CONFIG.OPTIONS} records.`);

const ids = new Set();
for (const r of records) {
    if (!r || typeof r !== "object" || Array.isArray(r))
        throw new Error("Invalid catalogue record.");
    const bad = FIELDS.filter((f) =>
        f === "keywords"
            ? !Array.isArray(r.keywords) ||
              r.keywords.some((k) => typeof k !== "string" || !k.trim())
            : typeof r[f] !== "string" || !r[f].trim(),
    );
    for (const field of Object.keys(r)) if (!FIELDS.includes(field)) bad.push(field);
    if (!/^[a-z0-9-]+$/.test(r.asset_id ?? "")) bad.push("asset_id format");
    if (ids.has(r.asset_id)) bad.push("duplicate asset_id");
    if (r.asset_id === "none" || r.asset_id === "random") bad.push("reserved asset_id");
    if (!Object.hasOwn(MIMES, r.mime)) bad.push("mime");
    if (bad.length) throw new Error(`${r.asset_id}: invalid ${bad.join(", ")}`);
    ids.add(r.asset_id);
}

const images = join(dirname(file), "images");
const imageKey = (r) => `${r.asset_id}.${MIMES[r.mime]}`;
const imagePath = (r) => join(images, imageKey(r));
const missing = records.map(imagePath).filter((path) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    return !stat?.isFile() || !stat.size;
});
if (missing.length) {
    console.error(
        `Import requires existing image files. Missing or empty (${missing.length}), including ${missing[0]}.`,
    );
    process.exit(1);
}

const UPSERT = `INSERT INTO assets (asset_id, keywords, meaning, alt, source_url, mime)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT(asset_id) DO UPDATE SET keywords = excluded.keywords, meaning = excluded.meaning, alt = excluded.alt, source_url = excluded.source_url, mime = excluded.mime`;
const values = (r) => [
    r.asset_id,
    JSON.stringify(r.keywords),
    r.meaning,
    r.alt,
    r.source_url,
    r.mime,
];
const wanted = new Set(records.map(imageKey));
const wranglerBin = fileURLToPath(
    new URL("./bin/wrangler.js", import.meta.resolve("wrangler/package.json")),
);
let config = "wrangler.jsonc";
if (remote) {
    const base = JSON.parse(readFileSync(config, "utf8"));
    const target = preview ? base.previews : base;
    const d1 = target.d1_databases.find((binding) => binding.binding === "MEME_DB");
    const r2 = target.r2_buckets.find((binding) => binding.binding === "MEME_IMAGES");
    if (!d1 || !r2) throw new Error("Missing catalogue bindings.");
    mkdirSync(".wrangler", { recursive: true });
    config = `.wrangler/import-${process.pid}.json`;
    writeFileSync(
        config,
        JSON.stringify({
            name: `${base.name}-import`,
            account_id: base.account_id,
            compatibility_date: base.compatibility_date,
            d1_databases: [{ ...d1, migrations_dir: join("..", d1.migrations_dir), remote: true }],
            r2_buckets: [{ ...r2, remote: true }],
        }),
    );
}
try {
    const location = remote ? ["--remote"] : ["--local", "--force"];
    execFileSync(
        process.execPath,
        [wranglerBin, "d1", "migrations", "apply", "MEME_DB", ...location, "-c", config],
        { stdio: "inherit" },
    );
    const { getPlatformProxy } = await import("wrangler");
    const {
        env: { MEME_DB: db, MEME_IMAGES: bucket },
        dispose,
    } = await getPlatformProxy({ configPath: config, remoteBindings: remote, persist: !remote });
    try {
        if (ifEmpty && (await db.prepare("SELECT 1 FROM assets LIMIT 1").first())) {
            console.log("Local catalogue already exists.");
        } else {
            const stored = new Map();
            const obsolete = [];
            let cursor;
            do {
                const page = await bucket.list({ cursor, include: ["httpMetadata"] });
                const stale = [];
                for (const object of page.objects) {
                    if (wanted.has(object.key)) stored.set(object.key, object);
                    else if (!ifEmpty && MEDIA_KEY.test(object.key)) stale.push(object.key);
                }
                if (stale.length) obsolete.push(stale);
                cursor = page.truncated ? page.cursor : undefined;
            } while (cursor);
            for (const r of records) {
                const key = imageKey(r);
                const data = readFileSync(imagePath(r));
                const existing = stored.get(key);
                if (
                    existing?.httpMetadata?.contentType === r.mime &&
                    existing.etag === createHash("md5").update(data).digest("hex")
                )
                    continue;
                await bucket.put(key, data, { httpMetadata: { contentType: r.mime } });
            }
            await db.batch([
                ...records.map((r) => db.prepare(UPSERT).bind(...values(r))),
                db
                    .prepare(
                        "DELETE FROM assets WHERE asset_id NOT IN (SELECT value FROM json_each(?))",
                    )
                    .bind(JSON.stringify([...ids])),
            ]);
            for (const keys of obsolete) await bucket.delete(keys);
            console.log(
                `Imported ${records.length} records, removed ${obsolete.flat().length} obsolete images.`,
            );
        }
    } finally {
        await dispose();
    }
} finally {
    if (remote) rmSync(config, { force: true });
}

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [file, ...flags] = process.argv.slice(2);
const remote = flags.includes("--remote");
const preview = flags.includes("--preview");
if (!file || remote === flags.includes("--local")) {
    console.error("Usage: node scripts/import.mjs <catalogue.json> --local | --remote [--preview]");
    process.exit(1);
}

const MIMES = { "image/png": "png", "image/jpeg": "jpg" };
const FIELDS = ["asset_id", "family_id", "modes", "category", "keywords", "meaning", "alt", "source_url", "licence", "mime", "translations"];
const records = JSON.parse(readFileSync(file, "utf8"));
const ids = new Set();
for (const r of records) {
    const bad = FIELDS.filter((f) => r[f] === undefined || r[f] === "");
    if (!/^[a-z0-9-]+$/.test(r.asset_id ?? "")) bad.push("asset_id format");
    if (ids.has(r.asset_id)) bad.push("duplicate asset_id");
    if (!MIMES[r.mime]) bad.push("mime");
    if (!r.modes?.length || r.modes.some((m) => m !== "intent" && m !== "reply")) bad.push("modes");
    const pl = r.translations?.pl;
    if (!pl?.alt || !pl?.meaning || !pl?.keywords?.length) bad.push("translations.pl");
    if (bad.length) throw new Error(`${r.asset_id}: invalid ${bad.join(", ")}`);
    ids.add(r.asset_id);
}

const images = join(dirname(file), "images");
mkdirSync(images, { recursive: true });
async function image(r) {
    const path = join(images, `${r.asset_id}.${MIMES[r.mime]}`);
    if (!existsSync(path)) {
        if (!r.origin_url) throw new Error(`${r.asset_id}: missing ${path} and no origin_url`);
        const res = await fetch(r.origin_url);
        const type = res.headers.get("content-type");
        if (!res.ok || type !== r.mime) throw new Error(`${r.asset_id}: download ${res.status} ${type}`);
        writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    }
    return path;
}

const UPSERT = `INSERT INTO assets (asset_id, family_id, modes, category, keywords, meaning, alt, source_url, origin_url, licence, mime, translations)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(asset_id) DO UPDATE SET family_id = excluded.family_id, modes = excluded.modes, category = excluded.category, keywords = excluded.keywords, meaning = excluded.meaning, alt = excluded.alt, source_url = excluded.source_url, origin_url = excluded.origin_url, licence = excluded.licence, mime = excluded.mime, translations = excluded.translations`;
const values = (r) => [
    r.asset_id,
    r.family_id,
    JSON.stringify(r.modes),
    r.category,
    JSON.stringify(r.keywords),
    r.meaning,
    r.alt,
    r.source_url,
    r.origin_url ?? null,
    r.licence,
    r.mime,
    JSON.stringify(r.translations),
];
const migrations = readdirSync("migrations")
    .sort()
    .map((f) => readFileSync(join("migrations", f), "utf8"));

if (remote) {
    const db = preview ? "meme-db-preview" : "meme-db";
    const bucket = preview ? "meme-images-preview" : "meme-images";
    const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { stdio: "inherit", shell: process.platform === "win32" });
    const lit = (v) => (v === null ? "NULL" : `'${String(v).replaceAll("'", "''")}'`);
    const sql = records.map((r) => {
        const vals = values(r).map(lit);
        return UPSERT.replace(/\?/g, () => vals.shift()) + ";";
    });
    mkdirSync(".wrangler", { recursive: true });
    writeFileSync(".wrangler/import.sql", sql.join("\n"));
    wrangler("d1", "migrations", "apply", db, "--remote");
    wrangler("d1", "execute", db, "--remote", "--file", ".wrangler/import.sql");
    for (const r of records)
        wrangler("r2", "object", "put", `${bucket}/${r.asset_id}.${MIMES[r.mime]}`, "--remote", "--file", await image(r), "--content-type", r.mime);
} else {
    const { getPlatformProxy } = await import("wrangler");
    const { env, dispose } = await getPlatformProxy({ configPath: "wrangler.jsonc", persist: { path: ".wrangler/state/v3" } });
    for (const s of migrations.join("\n").split(";").map((s) => s.trim()).filter(Boolean)) await env.MEME_DB.prepare(s).run();
    await env.MEME_DB.batch(records.map((r) => env.MEME_DB.prepare(UPSERT).bind(...values(r))));
    for (const r of records)
        await env.MEME_IMAGES.put(`${r.asset_id}.${MIMES[r.mime]}`, readFileSync(await image(r)), { httpMetadata: { contentType: r.mime } });
    const { n } = await env.MEME_DB.prepare("SELECT COUNT(*) AS n FROM assets").first();
    await dispose();
    console.log(`Imported ${records.length} records locally; ${n} assets in the local catalogue.`);
}

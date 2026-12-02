import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const pages = Number(process.argv[2] ?? 50);
const query = process.argv[3] ?? "";
const dir = ".wrangler/catalogue";
const out = `${dir}/candidates${query ? `-${query.replace(/[^a-z0-9]+/gi, "-")}` : ""}.json`;
const earlier = existsSync(dir) ? readdirSync(dir).filter((f) => /^candidates.*.json$/.test(f) && `${dir}/${f}` !== out).flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"))) : [];
const UA = { "user-agent": "meme-protocol-catalogue/1.0 (+https://github.com/serio-ngo/meme-protocol)" };
const seed = JSON.parse(readFileSync("catalogue/catalogue.json", "utf8"));
const known = new Set([...seed, ...earlier].map((r) => r.origin_url.split("/").pop().split(".")[0]));
const taken = new Set([...seed, ...earlier].map((r) => r.asset_id));
const slug = (s) =>
    s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const found = [];
for (let p = 1; p <= pages; p++) {
    const html = await (await fetch(`https://imgflip.com/${query.startsWith("q=") ? "memesearch" : "memetemplates"}?${query ? `${query}&` : ""}page=${p}`, { headers: UA })).text();
    for (const box of html.split('class="mt-box"').slice(1)) {
        const m = box.match(/href="\/meme\/([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?src="\/\/i\.imgflip\.com\/\d\/([0-9a-z]+)\.jpg"/);
        if (!m) continue;
        const [, path, title, code] = m;
        if (known.has(code)) continue;
        known.add(code);
        found.push({ path, title: title.trim().replaceAll("&amp;", "&").replaceAll("&#039;", "'").replaceAll("&quot;", '"'), code });
    }
    console.log(`page ${p}: ${found.length} candidates`);
    await sleep(500);
}

mkdirSync("catalogue/images", { recursive: true });
const FORMATS = [["jpg", "image/jpeg"], ["png", "image/png"]];
const jobs = found.map((f) => {
    let id = slug(f.title) || `template-${f.code}`;
    if (taken.has(id) || id === "none" || id === "random") id = `${id}-${f.code}`;
    taken.add(id);
    return { ...f, id };
});
async function download(f) {
    for (const [ext, mime] of FORMATS) {
        const path = `catalogue/images/${f.id}.${ext}`;
        const record = { asset_id: f.id, title: f.title, source_url: `https://imgflip.com/meme/${f.path}`, origin_url: `https://i.imgflip.com/${f.code}.${ext}`, mime };
        if (existsSync(path)) return record;
        const res = await fetch(record.origin_url, { headers: UA });
        if (res.ok && res.headers.get("content-type") === mime) {
            writeFileSync(path, Buffer.from(await res.arrayBuffer()));
            return record;
        }
    }
    console.log(`skip ${f.code}: no image`);
    return null;
}
const results = new Array(jobs.length);
let next = 0;
await Promise.all(
    Array.from({ length: 6 }, async () => {
        while (next < jobs.length) {
            const i = next++;
            results[i] = await download(jobs[i]).catch((e) => (console.log(`skip ${jobs[i].code}: ${e.message}`), null));
            if (i % 100 === 0) console.log(`downloaded ${i}/${jobs.length}`);
        }
    }),
);
const candidates = results.filter(Boolean);
mkdirSync(dir, { recursive: true });
writeFileSync(out, JSON.stringify(candidates, null, 1));
console.log(`${candidates.length} candidates downloaded to catalogue/images, list in ${out}`);

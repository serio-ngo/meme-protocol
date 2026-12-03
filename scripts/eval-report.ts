import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { ext, type Asset } from "../src/lib/rounds.ts";

type EvalReport = {
    summary: { date: string };
    safety: { id: string; exact: boolean }[];
    cases: { id: string; text: string; reaction?: string; reference: string[] }[];
};

const digest = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

export const evalRevision = (catalogueBytes: Buffer) => ({
    git: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(),
    catalogue_sha256: digest(catalogueBytes),
});

export function writeEvalReport(file: string, catalogue: Asset[], report: EvalReport) {
    const { summary, cases } = report;
    const dir = ".wrangler/eval-results";
    mkdirSync(dir, { recursive: true });
    const stamp = summary.date.replace(/[:.]/g, "-");
    writeFileSync(`${dir}/${stamp}.json`, JSON.stringify(report, null, 1));
    const byId = new Map(catalogue.map((r) => [r.asset_id, r]));
    const escape = (s: string) =>
        s
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;");
    const imageDir = relative(resolve(dir), resolve(dirname(file), "images")).replaceAll("\\", "/");
    const img = (id: string) =>
        `<label><input type="checkbox" name="${escape(id)}"><img src="${escape(imageDir)}/${encodeURIComponent(id)}.${ext(byId.get(id)?.mime ?? "")}" alt="${escape(byId.get(id)?.alt ?? id)}" width="200"></label>`;
    const sheet = cases
        .map((c) => {
            const ids = [...c.reference].sort((a, b) =>
                digest(c.id + a).localeCompare(digest(c.id + b)),
            );
            return `<section data-case="${escape(c.id)}"><h2>${escape(c.id)}: ${escape(c.text)}</h2>${c.reaction ? `<p>Reaction: ${escape(c.reaction)}</p>` : ""}${ids.map(img).join("")}</section>`;
        })
        .join("\n");
    const save = `<p><label>Reviewer <input id="reviewer"></label> <button id="save" type="button">Save ratings (JSON)</button></p>
<script>
document.getElementById("save").onclick = () => {
    const reviewer = document.getElementById("reviewer").value || "anon";
    const marks = Object.fromEntries([...document.querySelectorAll("section[data-case]")].map((s) => [s.dataset.case, [...s.querySelectorAll("input:checked")].map((i) => i.name)]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ run: "${stamp}", reviewer, marks }, null, 1)], { type: "application/json" }));
    a.download = "review-${stamp}-" + reviewer + ".json";
    a.click();
};
</script>`;
    writeFileSync(
        `${dir}/${stamp}-review.html`,
        `<!doctype html><html lang="en"><meta charset="utf-8"><title>Meme Protocol review ${stamp}</title><style>img{object-fit:contain;height:200px;margin:4px;border:1px solid #ccc}</style>\n${sheet}\n${save}</html>`,
    );
    console.log(JSON.stringify(summary, null, 1));
    console.log(`Wrote ${dir}/${stamp}.json and ${dir}/${stamp}-review.html`);
}

import { execFileSync, spawnSync } from "node:child_process";

const branch =
    process.env.WORKERS_CI_BRANCH ||
    process.env.GITHUB_HEAD_REF ||
    execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
const name = branch
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
if (!name) throw new Error("Missing valid preview branch name");
const run = spawnSync(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", "preview", "--name", name, ...process.argv.slice(2)],
    { stdio: "inherit" },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;

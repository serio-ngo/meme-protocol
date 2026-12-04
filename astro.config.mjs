import { readFile, writeFile } from "node:fs/promises";
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { SECURITY_HEADERS } from "./src/lib/config.ts";

const securityHeaders = {
    name: "security-headers",
    hooks: {
        "astro:build:done": async ({ dir }) => {
            const file = new URL("_headers", dir);
            const rest = await readFile(file, "utf8").catch(() => "");
            const rules = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
            await writeFile(file, ["/*", ...rules, rest].join("\n"));
        },
    },
};

export default defineConfig({
    site: "https://meme.serio.org.pl",
    output: "server",
    adapter: cloudflare({ imageService: "passthrough", remoteBindings: false }),
    integrations: [securityHeaders],
    session: false,
    trailingSlash: "never",
    build: { format: "directory" },
    server: { port: 4321 },
});

import { readFile, writeFile } from "node:fs/promises";
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import { PREVIEW, SECURITY_HEADERS, SITE } from "./src/lib/config.ts";

const securityHeaders = {
    name: "security-headers",
    hooks: {
        "astro:build:done": async ({ dir }) => {
            const file = new URL("_headers", dir);
            const rest = await readFile(file, "utf8").catch(() => "");
            const rules = Object.entries(SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
            await writeFile(
                file,
                ["/*", ...rules, PREVIEW.assets, "  X-Robots-Tag: noindex", rest].join("\n"),
            );
        },
    },
};

const PRELOAD_HELPER = "\0vite/preload-helper.js";
const passThroughPreload = {
    name: "pass-through-preload",
    enforce: "pre",
    resolveId: (id) => (id === PRELOAD_HELPER ? id : null),
    load: (id) => (id === PRELOAD_HELPER ? "export const __vitePreload = (load) => load();" : null),
};

const chunks = [
    {
        name: "shared",
        test: /src[\\/](lib[\\/](config|preferences)|ascii[\\/]board|components[\\/]ascii-loader)\.ts$/,
    },
    { name: "flow-browser", test: /src[\\/]components[\\/]flow-(browser|clipboard)\.ts$/ },
    { name: "profile", test: /src[\\/]lib[\\/]profile\.ts$/ },
    { name: "answer-card", test: /src[\\/]components[\\/]answer-card\.ts$/ },
    { name: "life", test: /src[\\/]components[\\/]life\.ts$/ },
    { name: "account", test: /src[\\/]components[\\/]account\.ts$/ },
    { name: "times-score", test: /src[\\/]lib[\\/]score\.ts$/ },
    { name: "page-profile", test: /src[\\/]components[\\/]profile-page\.ts$/ },
    { name: "consent", test: /src[\\/]components[\\/]consent\.ts$/ },
];

export default defineConfig({
    site: SITE,
    output: "server",
    adapter: cloudflare({ imageService: "passthrough", remoteBindings: false }),
    integrations: [securityHeaders],
    session: false,
    trailingSlash: "never",
    build: { format: "directory" },
    vite: {
        build: { modulePreload: false },
        environments: {
            client: {
                build: { rolldownOptions: { output: { codeSplitting: { groups: chunks } } } },
            },
        },
        plugins: [passThroughPreload],
    },
    server: { port: 4321 },
});

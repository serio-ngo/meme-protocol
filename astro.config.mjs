import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
    site: "https://meme.serio.org.pl",
    output: "server",
    adapter: cloudflare({ imageService: "passthrough", remoteBindings: false }),
    session: false,
    trailingSlash: "never",
    build: { format: "directory" },
    server: { port: 4321 },
});

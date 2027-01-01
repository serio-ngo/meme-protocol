import { defineConfig } from "@playwright/test";
import { PREF } from "./src/lib/config.ts";

const port = 8794;
const refused = JSON.stringify({ yes: false, until: Date.now() + 24 * 60 * 60_000 });

export default defineConfig({
    testDir: "tests/e2e",
    fullyParallel: true,
    reporter: process.env.CI ? "github" : "list",
    timeout: 20_000,
    expect: { timeout: 3_000 },
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        channel: "chromium",
        hasTouch: true,
        viewport: { width: 390, height: 820 },
        storageState: {
            cookies: [],
            origins: [
                {
                    origin: `http://127.0.0.1:${port}`,
                    localStorage: [{ name: PREF.consent, value: refused }],
                },
            ],
        },
    },
    webServer: {
        command: `npm run build && npx wrangler d1 migrations apply MEME_DB --local && npx wrangler dev --local --ip 127.0.0.1 --port ${port}`,
        url: `http://127.0.0.1:${port}/`,
        timeout: 180_000,
        reuseExistingServer: false,
    },
});

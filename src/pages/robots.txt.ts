import type { APIRoute } from "astro";
import { BLOCKED_CRAWLERS, SITEMAP } from "../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        [
            "User-agent: *\nAllow: /",
            ...BLOCKED_CRAWLERS.map((bot) => `User-agent: ${bot}\nDisallow: /`),
            `Sitemap: ${new URL(SITEMAP, site)}\n`,
        ].join("\n\n"),
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

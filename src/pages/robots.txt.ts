import type { APIRoute } from "astro";
import { ALLOWED_CRAWLERS, SITEMAP } from "../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        [
            ...ALLOWED_CRAWLERS.map((bot) => `User-agent: ${bot}\nAllow: /`),
            `Sitemap: ${new URL(SITEMAP, site)}\n`,
        ].join("\n\n"),
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

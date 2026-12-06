import type { APIRoute } from "astro";
import { SITEMAP } from "../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nSitemap: ${new URL(SITEMAP, site)}\n`,
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

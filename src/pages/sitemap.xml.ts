import type { APIRoute } from "astro";
import { siteUrls } from "../lib/translations.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${siteUrls(site!)
            .map((url) => `<url><loc>${url}</loc></url>`)
            .join("")}</urlset>`,
        { headers: { "Content-Type": "application/xml; charset=utf-8" } },
    );

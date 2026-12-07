import type { APIRoute } from "astro";
import { LANGUAGES, MODES, PATHS, ROUTES } from "../lib/config.ts";
import { localPath } from "../lib/translations.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
    const urls = LANGUAGES.flatMap((language) =>
        ["/", ...MODES.map((mode) => PATHS[mode]), ROUTES.terms, ROUTES.stats].map(
            (path) => `<url><loc>${new URL(localPath(language, path), site)}</loc></url>`,
        ),
    );
    return new Response(
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`,
        {
            headers: { "Content-Type": "application/xml; charset=utf-8" },
        },
    );
};

import type { APIRoute } from "astro";
import { BRAND, BRAND_PAGE, MANIFEST } from "../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = () =>
    new Response(
        JSON.stringify({
            id: MANIFEST.start,
            start_url: MANIFEST.start,
            scope: MANIFEST.start,
            name: BRAND_PAGE.name,
            display: MANIFEST.display,
            background_color: BRAND.background,
            theme_color: BRAND.accent,
            icons: BRAND_PAGE.installIcons.map((icon) => ({ ...icon, type: "image/png" })),
        }),
        { headers: { "Content-Type": "application/manifest+json" } },
    );

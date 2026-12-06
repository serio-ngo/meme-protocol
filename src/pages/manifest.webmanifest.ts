import type { APIRoute } from "astro";
import { BRAND } from "../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = () =>
    new Response(
        JSON.stringify({
            id: "/",
            start_url: "/",
            scope: "/",
            name: BRAND.name,
            display: "standalone",
            background_color: BRAND.background,
            theme_color: BRAND.accent,
            icons: BRAND.installIcons.map((src, index) => ({
                src,
                sizes: index === 0 ? "192x192" : "512x512",
                type: "image/png",
                purpose: index === 0 ? "any" : "any maskable",
            })),
        }),
        { headers: { "Content-Type": "application/manifest+json" } },
    );

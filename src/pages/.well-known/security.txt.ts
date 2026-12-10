import type { APIRoute } from "astro";
import { SECURITY_TXT, TERMS_LINKS } from "../../lib/config.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        [
            `Contact: mailto:${TERMS_LINKS.contact}`,
            `Expires: ${new Date(Date.now() + SECURITY_TXT.days * 86_400_000).toISOString()}`,
            `Preferred-Languages: ${SECURITY_TXT.languages}`,
            `Canonical: ${new URL(SECURITY_TXT.path, site)}`,
            "",
        ].join("\n"),
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

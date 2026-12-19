import type { APIRoute } from "astro";
import { BRAND_PAGE, HOME_DESCRIPTIONS } from "../lib/config.ts";
import { siteUrls } from "../lib/translations.ts";

export const prerender = true;

export const GET: APIRoute = ({ site }) =>
    new Response(
        [
            `# ${BRAND_PAGE.name}`,
            "",
            `> ${HOME_DESCRIPTIONS.en}`,
            "",
            HOME_DESCRIPTIONS.pl,
            "",
            "## Pages",
            "",
            ...siteUrls(site!).map((url) => `- ${url}`),
            "",
            "## Source",
            "",
            `- ${BRAND_PAGE.source}`,
            "",
        ].join("\n"),
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

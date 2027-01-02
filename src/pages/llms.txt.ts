import type { APIRoute } from "astro";
import { BRAND_PAGE, HOME_DESCRIPTIONS } from "../lib/config.ts";
import { sitePages } from "../lib/translations.ts";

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
            ...sitePages(site!).map(
                ({ url, title, about }) => `- [${title}](${url})${about ? `: ${about}` : ""}`,
            ),
            "",
            "## Source",
            "",
            `- [GitHub](${BRAND_PAGE.source})`,
            "",
        ].join("\n"),
        { headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );

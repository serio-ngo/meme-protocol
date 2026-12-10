import { handle } from "@astrojs/cloudflare/handler";
import { api } from "./lib/api.ts";
import { PREVIEW_HOST, ROUTES, SECURITY_HEADERS } from "./lib/config.ts";

export default {
    async fetch(req: Request, env: Env, ctx: ExecutionContext) {
        const { hostname, pathname } = new URL(req.url);
        const response = await (pathname.startsWith(ROUTES.api)
            ? api(req, env)
            : handle(req, env, ctx));
        const secured = new Response(response.body, response);
        for (const [name, value] of Object.entries(SECURITY_HEADERS))
            secured.headers.set(name, value);
        if (hostname.endsWith(PREVIEW_HOST)) secured.headers.set("x-robots-tag", "noindex");
        return secured;
    },
};

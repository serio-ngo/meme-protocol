import { handle } from "@astrojs/cloudflare/handler";
import { api } from "./lib/api.ts";
import { ROUTES, SECURITY_HEADERS } from "./lib/config.ts";

export default {
    async fetch(req: Request, env: Env, ctx: ExecutionContext) {
        const { pathname } = new URL(req.url);
        const response = await (pathname.startsWith(ROUTES.api) || pathname.startsWith(ROUTES.media)
            ? api(req, env)
            : handle(req, env, ctx));
        const secured = new Response(response.body, response);
        for (const [name, value] of Object.entries(SECURITY_HEADERS))
            secured.headers.set(name, value);
        return secured;
    },
};

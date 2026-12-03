import { handle } from "@astrojs/cloudflare/handler";
import { api } from "./lib/api.ts";
import { ROUTES } from "./lib/config.ts";

export default {
    fetch(req: Request, env: Env, ctx: ExecutionContext) {
        const { pathname } = new URL(req.url);
        return pathname.startsWith(ROUTES.api) || pathname.startsWith(ROUTES.media)
            ? api(req, env)
            : handle(req, env, ctx);
    },
};

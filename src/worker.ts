import { handle } from "@astrojs/cloudflare/handler";
import { api } from "./lib/api.ts";

export default {
    fetch(req: Request, env: Env, ctx: ExecutionContext) {
        const { pathname } = new URL(req.url);
        return pathname.startsWith("/api/") || pathname.startsWith("/media/") ? api(req, env) : handle(req, env, ctx);
    },
};

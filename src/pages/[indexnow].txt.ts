import type { APIRoute } from "astro";
import { INDEXNOW } from "../lib/config.ts";

export const prerender = true;

export const getStaticPaths = () => [{ params: { indexnow: INDEXNOW.key } }];

export const GET: APIRoute = () =>
    new Response(INDEXNOW.key, { headers: { "Content-Type": "text/plain; charset=utf-8" } });

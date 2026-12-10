import { INDEXNOW, SITE, SITEMAP } from "../src/lib/config.ts";

export const submission = (sitemap) => {
    const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    if (!urlList.length) throw new Error("The sitemap lists no URLs.");
    return {
        host: new URL(SITE).host,
        key: INDEXNOW.file,
        keyLocation: new URL(`/${INDEXNOW.file}.txt`, SITE).href,
        urlList,
    };
};

if (import.meta.main) {
    const sitemap = await fetch(new URL(SITEMAP, SITE));
    if (!sitemap.ok) throw new Error(`Sitemap ${sitemap.status}`);
    const body = submission(await sitemap.text());
    const sent = await fetch(INDEXNOW.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
    });
    if (!sent.ok) throw new Error(`IndexNow ${sent.status}: ${await sent.text()}`);
    console.log(`IndexNow ${sent.status}: ${body.urlList.length} URLs`);
}

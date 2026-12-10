import { INDEXNOW, SITE, SITEMAP } from "../src/lib/config.ts";
import { siteUrls } from "../src/lib/translations.ts";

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

export const deployed = (key, sitemap) =>
    key.trim() === INDEXNOW.file &&
    [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).join() === siteUrls(SITE).join();

const live = async () => {
    const [key, sitemap] = await Promise.all(
        [`/${INDEXNOW.file}.txt`, SITEMAP].map((path) =>
            fetch(new URL(path, SITE), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")),
        ),
    );
    return deployed(key, sitemap) && sitemap;
};

if (import.meta.main) {
    const end = Date.now() + INDEXNOW.waitMs;
    let sitemap;
    while (!(sitemap = await live())) {
        if (Date.now() > end)
            throw new Error("Production does not serve this commit's key and sitemap yet.");
        await new Promise((resolve) => setTimeout(resolve, INDEXNOW.pollMs));
    }
    const body = submission(sitemap);
    const sent = await fetch(INDEXNOW.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
    });
    if (!sent.ok) throw new Error(`IndexNow ${sent.status}: ${await sent.text()}`);
    console.log(`IndexNow ${sent.status}: ${body.urlList.length} URLs`);
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { deployed, submission } from "../scripts/indexnow.mjs";
import { INDEXNOW, SITE, TERMS_LINKS } from "../src/lib/config.ts";
import { siteUrls } from "../src/lib/translations.ts";
import { GET as key } from "../src/pages/[indexnow].txt.ts";
import { GET as security } from "../src/pages/.well-known/security.txt.ts";
import { GET as llms } from "../src/pages/llms.txt.ts";
import { GET as robots } from "../src/pages/robots.txt.ts";
import { GET as sitemap } from "../src/pages/sitemap.xml.ts";

const text = async (route: (c: never) => Response | Promise<Response>) =>
    (await route({ site: new URL(SITE) } as never)).text();

test("robots.txt allows every crawler, AI included, and names the sitemap", async () => {
    const body = await text(robots);
    assert.doesNotMatch(body, /Disallow/);
    for (const bot of ["*", "Google-Extended", "Applebot-Extended"])
        assert.ok(body.includes(`User-agent: ${bot}\nAllow: /`), bot);
    assert.match(body, /Sitemap: https:\/\/znak\.serio\.org\.pl\/sitemap\.xml/);
});

test("llms.txt and the sitemap list the same public pages", async () => {
    const urls = siteUrls(SITE);
    const [list, xml] = [await text(llms), await text(sitemap)];
    for (const url of urls)
        assert.ok(list.includes(`](${url})`) && xml.includes(`<loc>${url}</loc>`), url);
});

test("security.txt names the contact and a future expiry", async () => {
    const body = await text(security);
    assert.match(body, new RegExp(`Contact: mailto:${TERMS_LINKS.contact}`));
    assert.ok(Date.parse(/Expires: (\S+)/.exec(body)![1]!) > Date.now());
});

test("IndexNow serves its key and submits every sitemap URL", async () => {
    assert.equal(await text(key), INDEXNOW.file);
    const body = submission(await text(sitemap));
    assert.deepEqual(body.urlList, siteUrls(SITE));
    assert.equal(body.keyLocation, `${SITE}/${INDEXNOW.file}.txt`);
    assert.throws(() => submission("<urlset></urlset>"));
});

test("IndexNow waits until production serves this commit's key and sitemap", async () => {
    const xml = await text(sitemap);
    assert.ok(deployed(`${INDEXNOW.file}\n`, xml));
    assert.ok(!deployed("Not found", xml));
    assert.ok(!deployed(INDEXNOW.file, xml.replace(/<url>.*?<\/url>/, "")));
});

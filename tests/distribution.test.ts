import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { SITE } from "../src/lib/config.ts";

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const read = (file: string) =>
    readFileSync(new URL(`../extension/${file}`, import.meta.url), "utf8");

test("the extension turns one selection into one image request to the site", async () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.deepEqual(manifest.permissions, ["contextMenus", "storage"]);
    assert.deepEqual(manifest.host_permissions, [`${SITE}/*`]);
    for (const key of ["content_scripts", "optional_permissions", "optional_host_permissions"])
        assert.equal(manifest[key], undefined);
    const result = read("result.js");
    assert.ok(result.includes(`"${SITE}"`));
    assert.ok(result.includes(`mode: "reply", text, media: "image", single: true`));
    type Click = { menuItemId: string; selectionText?: string };
    let setup = () => assert.fail("Missing install handler");
    let click: (info: Click) => Promise<void> = async () => assert.fail("Missing click handler");
    let menu: { id: string; contexts: string[] } | undefined;
    const stored: unknown[] = [];
    const tabs: string[] = [];
    runInNewContext(read(manifest.background.service_worker), {
        chrome: {
            runtime: { onInstalled: { addListener: (run: typeof setup) => (setup = run) } },
            contextMenus: {
                create: (info: typeof menu) => (menu = info),
                onClicked: { addListener: (run: typeof click) => (click = run) },
            },
            storage: { session: { set: async (value: unknown) => stored.push(value) } },
            i18n: { getMessage: () => "Reply with a meme" },
            tabs: { create: async ({ url }: { url: string }) => tabs.push(url) },
        },
    });
    setup();
    assert.deepEqual(plain(menu?.contexts), ["selection"]);
    await click({ menuItemId: menu!.id, selectionText: "Zażółć 😀 #?" });
    await click({ menuItemId: menu!.id, selectionText: " " });
    await click({ menuItemId: "other", selectionText: "x" });
    assert.deepEqual(plain(stored), [{ text: "Zażółć 😀 #?" }]);
    assert.deepEqual(tabs, ["result.html"]);
});

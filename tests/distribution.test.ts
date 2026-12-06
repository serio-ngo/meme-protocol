import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { CONFIG, REPLY_FRAGMENT } from "../src/lib/config.ts";

test("the selection shortcut is limited to context menus and bounded Reply links", () => {
    const read = (file: string) =>
        readFileSync(new URL(`../extension/${file}`, import.meta.url), "utf8");
    const manifest = JSON.parse(read("manifest.json"));
    assert.deepEqual(manifest.permissions, ["contextMenus"]);
    for (const key of [
        "host_permissions",
        "content_scripts",
        "optional_permissions",
        "optional_host_permissions",
    ])
        assert.equal(manifest[key], undefined);
    let language = "pl-PL";
    let setup: () => void = () => assert.fail("Missing install handler");
    type Click = { menuItemId: string; selectionText?: string; pageUrl?: string };
    let click: (info: Click) => void = () => assert.fail("Missing click handler");
    let menuItemId: string | undefined;
    let patterns: string[] = [];
    let contexts: string[] = [];
    const tabs: string[] = [];
    runInNewContext(read(manifest.background.service_worker), {
        chrome: {
            runtime: {
                onInstalled: {
                    addListener: (run: typeof setup) => {
                        setup = run;
                    },
                },
            },
            contextMenus: {
                create: (info: {
                    id: string;
                    documentUrlPatterns: string[];
                    contexts: string[];
                }) => {
                    menuItemId = info.id;
                    patterns = [...info.documentUrlPatterns];
                    contexts = [...info.contexts];
                },
                onClicked: {
                    addListener: (run: typeof click) => {
                        click = run;
                    },
                },
            },
            i18n: { getUILanguage: () => language, getMessage: () => "Reply with a meme" },
            tabs: { create: ({ url }: { url: string }) => tabs.push(url) },
        },
    });
    setup();
    assert.deepEqual(patterns, ["http://*/*", "https://*/*"]);
    assert.deepEqual(contexts, ["selection"]);
    assert.ok(menuItemId);
    const selectionText = "Zażółć 😀&#?+".padEnd(CONFIG.TEXT_MAX, "x");
    click({ menuItemId, selectionText, pageUrl: "https://example.com/private" });
    const url = new URL(tabs[0]!);
    assert.equal(url.origin, "https://meme.serio.org.pl");
    assert.equal(url.pathname, "/reply");
    assert.equal(url.search, "");
    assert.equal(decodeURIComponent(url.hash.slice(REPLY_FRAGMENT.length)), selectionText);
    language = "de-DE";
    click({ menuItemId, selectionText: selectionText + "x" });
    click({ menuItemId, selectionText: " " });
    click({ menuItemId, selectionText: "\ud800" });
    click({ menuItemId: "other", selectionText });
    assert.deepEqual(tabs.slice(1), [
        `https://meme.serio.org.pl/en/reply${REPLY_FRAGMENT}+`,
        "https://meme.serio.org.pl/en/reply",
        "https://meme.serio.org.pl/en/reply",
    ]);
});

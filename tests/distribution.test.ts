import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { BRAND, SITE } from "../src/lib/config.ts";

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

test("AC5 the extension shows the server's limit message and holds no length constant of its own", async () => {
    const source = read("result.js");
    assert.doesNotMatch(source, /\b1_?000\b/);
    const message = "Server limit message";
    const elements = new Map(
        ["status", "meme", "source"].map((id) => [id, { id, textContent: "", hidden: true }]),
    );
    const sent: string[] = [];
    await runInNewContext(`(async () => {\n${source}\n})()`, {
        chrome: {
            i18n: { getUILanguage: () => "en", getMessage: (key: string) => `i18n:${key}` },
            storage: {
                session: { get: async () => ({ text: "x".repeat(1_500) }), remove: async () => {} },
            },
        },
        document: { documentElement: {}, getElementById: (id: string) => elements.get(id) },
        fetch: async (_url: string, init: { body: string }) => (
            sent.push(init.body),
            new Response(JSON.stringify({ error: message }), { status: 400 })
        ),
        AbortSignal,
        Error,
        JSON,
        URL,
        Response,
    });
    assert.equal(sent.length, 1);
    assert.equal(elements.get("status")?.textContent, message);
});

test("install and extension icons have their advertised pixel dimensions", () => {
    const png = (path: string, size: number) => {
        const bytes = readFileSync(new URL(path, import.meta.url));
        assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [size, size], path);
    };
    assert.deepEqual(
        BRAND.installIcons.map((icon) => [icon.sizes, "purpose" in icon ? icon.purpose : "any"]),
        [
            ["192x192", "any"],
            ["512x512", "any"],
            ["512x512", "maskable"],
        ],
    );
    for (const icon of BRAND.installIcons) png(`../public${icon.src}`, parseInt(icon.sizes));
    png(`../public${BRAND.appleIcon}`, 180);
    const extensionIcons: Record<string, string> = JSON.parse(read("manifest.json")).icons;
    for (const [size, file] of Object.entries(extensionIcons))
        png(`../extension/${file}`, Number(size));
});

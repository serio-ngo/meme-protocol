import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BRAND_PAGE } from "../src/lib/config.ts";

test("install icons have their advertised pixel dimensions", () => {
    const png = (path: string, size: number) => {
        const bytes = readFileSync(new URL(path, import.meta.url));
        assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [size, size], path);
    };
    assert.deepEqual(
        BRAND_PAGE.installIcons.map((icon) => [
            icon.sizes,
            "purpose" in icon ? icon.purpose : "any",
        ]),
        [
            ["192x192", "any"],
            ["512x512", "any"],
            ["512x512", "maskable"],
        ],
    );
    for (const icon of BRAND_PAGE.installIcons) png(`../public${icon.src}`, parseInt(icon.sizes));
    png(`../public${BRAND_PAGE.appleIcon}`, 180);
});

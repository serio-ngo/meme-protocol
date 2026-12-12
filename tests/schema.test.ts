import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import * as v from "valibot";
import { ASCII_LIVE, ASCII_MEMES } from "../src/lib/config.ts";
import { Catalogue } from "../src/lib/schema.ts";

const load = (name: string) => JSON.parse(readFileSync(`catalogue/${name}.json`, "utf8"));

test("#30 AC1 both catalogue files pass the record schema; a missing alt, unknown emotion or duplicate ID fails", () => {
    for (const name of ["images", "gifs"]) {
        const records = load(name);
        assert.ok(v.is(Catalogue, records), name);
        const [head, ...rest] = records;
        const noAlt = { ...head, alt: undefined };
        for (const broken of [
            [noAlt, ...rest],
            [{ ...head, emotion: "anger" }, ...rest],
            [head, { ...rest[0], asset_id: head?.asset_id }, ...rest.slice(1)],
        ])
            assert.equal(v.is(Catalogue, broken), false, name);
    }
});

test(
    "#204 AC6 the ASCII catalogue holds same-origin PNG masters of four frog formats with the same seven fields",
    { skip: !ASCII_LIVE && "the ASCII collection is off" },
    () => {
        const records = load("ascii");
        assert.ok(v.is(Catalogue, records));
        assert.ok(records.length >= 250, String(records.length));
        const fields = ["alt", "asset_id", "emotion", "keywords", "meaning", "mime", "url"];
        for (const r of records) {
            assert.deepEqual(Object.keys(r).sort(), fields);
            assert.equal(r.mime, "image/png");
            assert.ok(r.url.startsWith(ASCII_MEMES.path) && existsSync(`public${r.url}`), r.url);
        }
        const templates = new Set(
            records.map((r: { asset_id: string }) => r.asset_id.split("-")[0]),
        );
        assert.deepEqual([...templates].sort(), Object.keys(ASCII_MEMES.templates).sort());
        assert.equal(v.is(Catalogue, [{ ...records[0], url: "/memes/../x.png" }]), false);
    },
);

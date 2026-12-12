import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as v from "valibot";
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

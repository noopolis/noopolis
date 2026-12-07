import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { parseJsonSliced } from "./city-map-json.ts";

describe("parseJsonSliced", () => {
  it("matches JSON.parse bit-for-bit on combined offline city payloads", async () => {
    const base = new URL("../../../../../../registry/cities/", import.meta.url);
    for (const city of ["berlin", "paris"] as const) {
      const mapRaw = readFileSync(new URL(`${city}/map.json`, base), "utf8").trim();
      const settledRaw = readFileSync(new URL(`${city}/settled.json`, base), "utf8").trim();
      const trafficRaw = readFileSync(new URL(`${city}/traffic.json`, base), "utf8").trim();
      const combined = `{"map":${mapRaw},"settled":${settledRaw},"traffic":${trafficRaw}}`;
      const sliced = await parseJsonSliced<unknown>(combined, 2);
      const expected = JSON.parse(combined) as unknown;
      assert.deepEqual(sliced, expected, `${city} sliced JSON matches JSON.parse`);
    }
  });

  it("handles escaped quotes, braces in strings, and large nested object arrays", async () => {
    const items = Array.from({ length: 4000 }, (_, i) => ({
      id: `item-${i}`,
      text: `escaped "quote" \\ and {braces} [brackets] , #${i}`,
      nums: [i, i + 1, i + 2],
    }));
    const raw = JSON.stringify({ items, flat: Array.from({ length: 40_000 }, (_, i) => i * 0.5) });
    assert.ok(raw.length > 200_000);
    const sliced = await parseJsonSliced<unknown>(raw, 1);
    assert.deepEqual(sliced, JSON.parse(raw));
  });
});

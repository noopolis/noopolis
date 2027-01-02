import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { test } from "vitest";
import { joinOpeningDetails } from "../src/worlds/contract/index.ts";
import { buildPickerPackage } from "./build-picker-catalog.ts";

test("the first Amsterdam view needs one small detail asset and the rest rejoins losslessly", async () => {
  const { openingDetails } = await buildPickerPackage(true, true);
  assert.ok(openingDetails);
  const first = openingDetails.get("opening");
  assert.ok(first);
  const sizes = [...openingDetails.values()].map((part) => gzipSync(JSON.stringify(part)).length);
  const read = (kind: string) => readFile(new URL("../../registry/cities/amsterdam/" + kind + ".json", import.meta.url), "utf8");
  const [roofs, yards] = await Promise.all([read("roofs"), read("yards")]);
  const fullBytes = gzipSync(roofs).length + gzipSync(yards).length;
  const firstBytes = gzipSync(JSON.stringify(first)).length;
  const total = sizes.reduce((sum, bytes) => sum + bytes, 0);
  assert.ok(firstBytes <= fullBytes * .30, `opening detail: ${firstBytes} of ${fullBytes} bytes`);
  assert.ok(total <= fullBytes * 1.12, `all detail assets: ${total} vs ${fullBytes} bytes`);
  const rest = [...openingDetails.entries()].filter(([part]) => part !== "opening").map(([, data]) => data);
  assert.deepEqual(joinOpeningDetails(first, rest.reverse()), { roofs: JSON.parse(roofs), yards: JSON.parse(yards) });
});

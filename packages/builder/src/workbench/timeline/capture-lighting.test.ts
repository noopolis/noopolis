import assert from "node:assert/strict";
import { test } from "vitest";
import { daylightAtMinute } from "./capture-lighting.ts";

test("daylightAtMinute wraps and brightens through midday", () => {
  const dawn = daylightAtMinute(6 * 60);
  const noon = daylightAtMinute(12 * 60);
  assert.ok(noon.light > dawn.light);
  assert.deepEqual(daylightAtMinute(-60), daylightAtMinute(23 * 60));
});

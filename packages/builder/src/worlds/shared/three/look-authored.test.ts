import { test, vi } from "vitest";
import assert from "node:assert/strict";
import * as files from "#body-models";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";

test("fitting a distant sleeper to the bed only uses crowd files", async () => {
  await preloadBodyModels(["far", "birds-far"]);
  const load = vi.spyOn(files, "loadBodyFile");
  try {
    const horse = lookModel("horse", "bay", "sleeping")!;
    const gull = lookModel("gull", "snow", "seated")!;
    assert.ok(horse.mid.faces.length && gull.mid.faces.length);
    assert.deepEqual(load.mock.calls, []);
    assert.ok(horse.near.length && gull.close.length);
    assert.deepEqual(load.mock.calls, [["horse"], ["birds"]]);
    await Promise.all(load.mock.results.map((entry) => entry.value));
  } finally {
    load.mockRestore();
  }
});

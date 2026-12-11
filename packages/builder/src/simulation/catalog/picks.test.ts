import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "vitest";
import { pickedPresets } from "./picks.ts";
import { presetCoverId } from "./preset-summary.ts";

const covers = new URL("../../../public/covers/", import.meta.url);

test("Our picks are Amsterdam, Brewed Awakening, the Almagro couple and the newsroom, each with a cover and one line", () => {
  const picks = pickedPresets();
  assert.deepEqual(picks.map((p) => p.template.id), [
    "society-amsterdam", "society-scene-brewed-awakening", "society-scene-covid-couple", "society-scene-clank-and-slop",
  ]);
  for (const { template, line } of picks) {
    const cover = presetCoverId(template);
    assert.ok(cover && existsSync(new URL(cover + ".avif", covers)), template.id + " has a committed cover");
    assert.match(line, /^[^\n]{10,90}$/, template.id);
    assert.doesNotMatch(line, /—/, "plain words, no dashes");
  }
});

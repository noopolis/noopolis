import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { test } from "vitest";
import type { OpeningMap } from "../src/app/picker-opening-map.ts";
import { buildFastPicker } from "./picker-assets.ts";

test("the Amsterdam picker overview carries ground, canals and coarse roofs", async () => {
  const files = new Map<string, string>();
  const font = "assets/dm-sans-latin-wght-normal-test.woff2";
  const first = "assets/build-herengracht-bank-test.webp", second = "assets/build-third-test.webp";
  const picker = await buildFastPicker((name, source) => files.set(name, source), [font, first, second]);
  const path = picker.cards.find(({ choiceId }) => choiceId === "template:society-amsterdam")?.openingMap;
  const source = path && files.get(path.slice(2));
  assert.ok(source);
  const css = files.get(picker.css.slice(2));
  assert.ok(css?.includes("build-herengracht-bank-test.webp"));
  assert.ok(css?.includes("build-third-test.webp"));
  const openingMap = JSON.parse(source) as OpeningMap;
  assert.ok(openingMap.land.length >= 6);
  assert.ok(openingMap.water.some((ring) => ring.length >= 6));
  assert.ok(openingMap.roofs.length > 100);
  const bytes = gzipSync(JSON.stringify(openingMap)).length;
  assert.ok(bytes < 75_000, "compressed overview is " + bytes + " bytes");
}, 45_000);

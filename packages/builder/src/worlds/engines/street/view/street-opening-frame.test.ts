// Real-map city societies open framed on their urban core while keeping full-map pan bounds, and portrait viewports
// apply an opening fill zoom so buildings stay legible on phones.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety, buenosAiresAlmagroSociety, pompeiiSociety, romeSociety } from "../../../../simulation/cities/index.ts";
import { openingPortraitZoom } from "./street-opening.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";

test.each([
  ["amsterdam", amsterdamSociety],
  ["pompeii", pompeiiSociety],
  ["rome", romeSociety],
  ["almagro", buenosAiresAlmagroSociety],
] as const)("%s opens with a tighter urban-core frame inside map bounds", (_slug, make) => {
  const scene = cityMapScene(validateSociety(make()), false, true);
  assert.ok(scene.frame, "real-map society should set an opening core frame");
  const [bl, br, bn, bf] = scene.bounds;
  const [fl, fr, fn, ff] = scene.frame;
  assert.ok(fl >= bl && fr <= br && fn >= bn && ff <= bf, "core frame stays inside map bounds");
  assert.ok((fr - fl) < (br - bl), "core frame is narrower than the full map");
});

test("openingPortraitZoom stays 1 on desktop and zooms in on portrait phones", () => {
  assert.equal(openingPortraitZoom(1440, 844), 1);
  assert.equal(openingPortraitZoom(800, 600), 1);
  const phone = openingPortraitZoom(390, 740);
  assert.ok(phone >= 1.8 && phone <= 2.8, `expected portrait phone zoom in [1.8, 2.8], got ${phone}`);
});

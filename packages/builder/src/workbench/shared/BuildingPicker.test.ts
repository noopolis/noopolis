import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, teamFields } from "@noopolis/model";
import { landmarksOf } from "./BuildingPicker.tsx";

test("a group choosing its building is not offered as a place to look near", () => {
  const s = emptySociety("Canal Street");
  s.teams.push({ ...teamFields("mulder", "Mulder family"), mapBuilding: 12 }, { ...teamFields("meijer", "Meijer Trading"), mapBuilding: 40 });
  assert.deepEqual(landmarksOf(s, true, "mulder").map((place) => place.name), ["Meijer Trading"]);
  assert.deepEqual(landmarksOf(s, true).map((place) => place.name), ["Mulder family", "Meijer Trading"]);
});

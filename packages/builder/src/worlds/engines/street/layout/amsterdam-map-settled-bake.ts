// What settling the baked map changes, worked out afresh: the map decoded unsettled against the same map settled here.
// scripts/amsterdam-map-settle.ts keeps it in amsterdam-map-settled.json; amsterdam-map-settled.test.ts checks the kept
// one still matches.
import { amsterdamMapFile } from "#amsterdam-map";
import { decodeAmsterdamMap } from "./amsterdam-map-data.ts";
import { settledChanges, type SettledMap } from "./amsterdam-map-settled.ts";

export function amsterdamMapSettlement(): SettledMap {
  const file = amsterdamMapFile();
  if (!file) throw new Error("No Amsterdam map file");
  const before = decodeAmsterdamMap(file, "none").buildings, after = decodeAmsterdamMap(file, "here").buildings;
  return settledChanges(before, after, file.buildings.rings.length);
}

// The street stairwells of Berlin's Alexanderplatz sit on a tram bed, a tree and facades where OSM maps their nodes.
// Settling moves each to the nearest spot where its whole drawn footprint is clear, and leaves clear ones alone.
import assert from "node:assert/strict";
import { test } from "vitest";
import { berlinSociety } from "../../../../simulation/catalog/index.ts";
import { cityMap } from "./city-map-data.ts";
import { ENTRANCE_MAX_SHIFT, entranceBoxes, settleStationEntrances } from "./city-entrance-settle.ts";
import { stopClearanceIndex, type PlacedStopBox } from "./city-stop-clearance.ts";
import { localFootprintClear } from "./city-stop-local.ts";
import { resolveRealTransitStops } from "./city-stop-real.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import { finishSteps } from "../../../contract/steps.ts";

const network = resolveCityTransit(berlinSociety());
const entrances = (network?.stations ?? []).flatMap((station) => station.entrances);
const map = cityMap("berlin");

test("Berlin's mapped Alexanderplatz stairwells collide with the map where OSM puts them", () => {
  assert.ok(entrances.length >= 5, `expected Berlin's baked entrances (got ${entrances.length})`);
  const index = stopClearanceIndex(map);
  const blocked = entrances.filter((ent) => {
    const local = index.localObstacles(ent.at, 12);
    return !entranceBoxes(ent, ent.at, ent.id).every((box) => localFootprintClear(local, box, []));
  });
  assert.ok(blocked.length >= 1, "the mapped points are not all clear, so settling has work to do");
});

test("settled stairwells stay within reach of the mapped point, are clear and keep their distance from each other", () => {
  const settled = finishSteps(settleStationEntrances(map, entrances, []));
  const index = stopClearanceIndex(map);
  const placed: PlacedStopBox[] = [];
  for (const ent of entrances) {
    const at = settled.get(ent.id)!;
    assert.ok(Math.hypot(at[0] - ent.at[0], at[1] - ent.at[1]) <= ENTRANCE_MAX_SHIFT, `${ent.id} moved no further than ${ENTRANCE_MAX_SHIFT}`);
    const local = index.localObstacles(at, 12);
    const boxes = entranceBoxes(ent, at, ent.id);
    for (const box of boxes) assert.ok(localFootprintClear(local, box, placed), `${ent.id} is clear at its settled spot`);
    placed.push(...boxes);
  }
});

test("a network resolves one settled mouth for every baked entrance", () => {
  assert.ok(network);
  const placement = resolveRealTransitStops(map, network, .7);
  for (const ent of entrances) assert.ok(placement.stationEntrances.has(ent.id), `${ent.id} has a settled mouth`);
});

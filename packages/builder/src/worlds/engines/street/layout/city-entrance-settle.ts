// Settles the street-level stairwells of baked underground stations clear of roads, tracks, buildings, trees and
// other stops. OSM maps an entrance node at the stair's mouth, which on a plaza or beside a facade often falls on a
// tram bed, a tree or a wall; the drawn stairwell (`drawStreetEntrance`) is far wider than a node. The nearest
// clear spot to the mapped point keeps the stairwell where a visitor looks for it. Pure layout geometry.
import type { WorkSteps } from "../../../core/index.ts";
import type { CityMap } from "./city-map-data.ts";
import { stopClearanceIndex, STOP_MAX_BOARDING_REACH, type PlacedStopBox } from "./city-stop-clearance.ts";
import { localFootprintClear } from "./city-stop-local.ts";
import type { DecodedStationEntrance } from "./city-transit-format.ts";
import type { Point2 } from "./street-path-types.ts";
import { ENTRANCE_LEN, ENTRANCE_PAVILION, ENTRANCE_WID } from "./underground-entrance-dims.ts";

/** Farthest a stairwell may move from its mapped point, in scene units. */
export const ENTRANCE_MAX_SHIFT = 6;
const STEP = 0.3;
const ANGLES = 24;

/** The oriented boxes the drawn stairwell (and its lift pavilion) covers at `at`. `facing` is the width axis. */
export function entranceBoxes(ent: Pick<DecodedStationEntrance, "yaw" | "wheelchair">, at: Point2, id: string): PlacedStopBox[] {
  const ux = Math.cos(ent.yaw), uz = Math.sin(ent.yaw);
  const facing: Point2 = [-uz, ux];
  const half = ENTRANCE_WID / 2 + 0.24;
  const boxes: PlacedStopBox[] = [{ id, center: at, facing, halfU: ENTRANCE_LEN / 2 + 0.24, backV: half, frontV: half }];
  if (ent.wheelchair) {
    const p = ENTRANCE_PAVILION, v = ENTRANCE_WID / 2 + p.offset;
    boxes.push({
      id, facing,
      center: [at[0] + ux * p.along + facing[0] * v, at[1] + uz * p.along + facing[1] * v],
      halfU: p.size / 2 + 0.04, backV: p.size / 2 + 0.04, frontV: p.size / 2 + 0.04,
    });
  }
  return boxes;
}

/**
 * The nearest clear spot to each mapped entrance of `entrances`, keyed by entrance id; an entrance that is clear where
 * it is mapped stays there, and one with no clear spot in reach keeps its mapped point so the audit still reports it.
 * `placed` lists the stops already furnished; settled stairwells are appended to it.
 */
export function* settleStationEntrances(
  map: CityMap,
  entrances: readonly DecodedStationEntrance[],
  placed: PlacedStopBox[],
  /** Off for recordings of older builds, which knew no cycle lanes, barriers, doors or parked cars here. */
  strict = true,
): WorkSteps<Map<string, Point2>> {
  const index = stopClearanceIndex(map);
  const settled = new Map<string, Point2>();
  for (let i = 0; i < entrances.length; i++) {
    if (i > 0 && i % 4 === 0) yield;
    const ent = entrances[i]!;
    const local = index.localObstacles(ent.at, ENTRANCE_MAX_SHIFT + STOP_MAX_BOARDING_REACH);
    const near = placed.filter((b) => Math.hypot(b.center[0] - ent.at[0], b.center[1] - ent.at[1]) <= ENTRANCE_MAX_SHIFT + 12);
    const clearAt = (at: Point2): PlacedStopBox[] | undefined => {
      const boxes = entranceBoxes(ent, at, ent.id);
      return boxes.every((box) => localFootprintClear(local, box, near, 0.02, 0.02, strict)) ? boxes : undefined;
    };
    let found: { at: Point2; boxes: PlacedStopBox[] } | undefined;
    for (let r = 0; r <= ENTRANCE_MAX_SHIFT && !found; r += STEP) {
      for (let k = 0; k < (r === 0 ? 1 : ANGLES) && !found; k++) {
        const angle = (k * Math.PI * 2) / ANGLES;
        const at: Point2 = [ent.at[0] + Math.cos(angle) * r, ent.at[1] + Math.sin(angle) * r];
        const boxes = clearAt(at);
        if (boxes) found = { at, boxes };
      }
    }
    settled.set(ent.id, found?.at ?? ent.at);
    if (found) placed.push(...found.boxes);
  }
  return settled;
}

import { decodeSteps } from "../../../core/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-buildings.ts";
import { fittedRoof } from "./city-map-fitted-roof.ts";
import { readRoofModel, type CityRoofsFile, type RoofModel } from "./city-map-roof-model.ts";
import type { SettledMap } from "./city-map-settled.ts";

type RoofFootprint = Pick<MapBuilding, "box" | "rings">;
export type OpeningRoofFootprints = ReadonlyMap<number, RoofFootprint>;

/** Retain raw footprints only where the settled geometry would change the surveyed roof fit. */
export function openingRoofFootprints(buildings: readonly MapBuilding[], settled: SettledMap, ringData: number): OpeningRoofFootprints | undefined {
  if (settled.buildings !== buildings.length || settled.ringData !== ringData) return;
  return new Map(settled.changes.flatMap(({ index, rings, box }) => {
    const building = buildings[index];
    return building && (rings !== undefined || box !== undefined) ? [[index, { box: building.box, rings: building.rings }]] : [];
  }));
}

/** Decode the section's roof records against the already decoded city, without rebuilding its map. */
export async function decodeOpeningRoofs(roofs: CityRoofsFile, buildings: readonly MapBuilding[], footprints: OpeningRoofFootprints,
  signal: AbortSignal): Promise<readonly MapBuilding[]> {
  const updates = await decodeSteps((function* (): Generator<void, [MapBuilding, RoofModel][], void> {
    const models: [MapBuilding, RoofModel][] = [];
    let index = 0, at = 0, count = 0;
    for (const delta of roofs.buildings) {
      index += delta;
      const building = buildings[index];
      if (!building) break;
      const footprint = footprints.get(index) ?? building;
      const [model, end] = readRoofModel(roofs.data, at, orientedBox(footprint.rings[0] ?? []));
      at = end;
      if (!building.roofModel) models.push([building, fittedRoof(model, footprint)]);
      if (++count % 128 === 0) yield;
    }
    return models;
  })(), () => signal.aborted);
  if (!updates || signal.aborted) return [];
  for (const [building, roof] of updates) building.roofModel = roof;
  return updates.map(([building]) => building);
}

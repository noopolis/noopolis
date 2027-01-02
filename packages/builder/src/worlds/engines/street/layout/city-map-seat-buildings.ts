import { pointInRing } from "../../../shared/layout/index.ts";
import type { MapBuilding } from "./city-map-buildings.ts";
import { paced } from "./city-map-steps.ts";
import { seatOffsetForFootprint, type TerrainField } from "./city-map-terrain.ts";

/** Seat each building on its terrain, then lift storeys that stand on a modelled pad. */
export function* seatMapBuildings(buildings: readonly MapBuilding[], terrain: TerrainField): Generator<void> {
  // Seat every building onto the highest point of its terrain footprint so no corner, edge or floor sits below ground.
  const lifts = new Map<number, number>();
  yield* paced(buildings, (b) => {
    if (b.hidden || b.use === "houseboat" || b.partOf !== undefined || !b.rings[0]?.length) return;
    const seat = seatOffsetForFootprint(b.rings, terrain.offsetAt);
    if (b.base < seat) {
      const delta = seat - b.base;
      b.base = seat; b.top += delta;
      if (b.eave !== undefined) b.eave += delta;
      lifts.set(b.index, delta);
    }
  });
  yield* paced(buildings, (b) => {
    if (b.hidden || b.use === "houseboat" || b.partOf === undefined || !b.rings[0]?.length) return;
    const parentLift = lifts.get(b.partOf) ?? 0;
    const seat = seatOffsetForFootprint(b.rings, terrain.offsetAt);
    const delta = Math.max(parentLift, Math.max(0, seat - b.base));
    if (delta > 0) { b.base += delta; b.top += delta; if (b.eave !== undefined) b.eave += delta; }
  });
  // A thin pad is the plateau surface. Anything standing on it rises to that top, or the pad cuts through it.
  // Lifting moves a building's base and top together, so which buildings are pads never changes.
  const pads = buildings.flatMap((pad) => {
    const ring = pad.rings[0];
    return !pad.hidden && pad.top - pad.base <= 0.5 && ring?.length ? [{ pad, ring }] : [];
  });
  yield* paced(buildings, (upper) => {
    if (upper.hidden || !upper.centre || !upper.rings[0]?.length) return;
    let floor = upper.base;
    for (const { pad, ring } of pads) {
      if (pad === upper) continue;
      if (pad.top <= floor) continue;
      if (pointInRing(upper.centre, ring)) floor = pad.top;
    }
    if (floor > upper.base) {
      const liftDelta = floor - upper.base;
      upper.top += liftDelta;
      if (upper.eave !== undefined) upper.eave += liftDelta;
      upper.base = floor;
    }
  });
}

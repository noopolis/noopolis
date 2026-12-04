// Centraal Station opened: under the concourse floor's rooms the passages carry stairs up to each platform island
// they pass under, and the level above shows the mapped platform islands and tracks under the train shed's columns.
// Fixtures are drawn in the station's plan frame, about its origin, heights above each floor.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { clipRing, earClip, inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { roomPieces } from "../../../shared/layout/footprint-floor.ts";
import { toPlan } from "../../../shared/layout/place-frame.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { AmsterdamMap, MapBuilding } from "./amsterdam-map-data.ts";
import { ringCentre } from "./amsterdam-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const PLATFORM = "#b9b2a6", PLATFORM_SIDE = "#8e877c", BALLAST = "#5f5850", BED = "#4a443e", RAIL = "#9aa0a6";
const COLUMN = "#56656c", STEP = "#aa9478", GAUGE = .3, ISLAND = .36;

// Where visitors arrive: the Stationsplein in front of Centraal Station, where its main doors open.
export const STATIONSPLEIN: Point2 = [214, -222];

/** Whether a station building is the great one: an outline of many parts over a large footprint. */
export const grandStation = (b: MapBuilding): boolean =>
  b.use === "station" && (b.parts?.length ?? 0) > 10 && ringArea(b.rings[0] ?? []) > 2000;

/** The concourse's stairs and the platform level's islands, tracks and shed columns. */
export function stationFixtures(map: AmsterdamMap, b: MapBuilding, frame: PlaceFrame, concourse: readonly StreetRoom[]): FloorFixtures[] {
  const local = ([x, z]: Point2): Point2 => { const [px, , pz] = toPlan(frame, [x, 0, z]); return [px - frame.x, pz - frame.z]; };
  const slab = .1 * frame.layout.scale, top = slab + ISLAND;
  const islands = map.cover.filter((cover) => cover.kind === "platform" && ringArea(cover.rings[0] ?? []) > 3
    && inFootprint(ringCentre(cover.rings[0] ?? []), b.rings)).map((cover) => (cover.rings[0] ?? []).map(local))
    .sort((p, q) => ringCentre(p)[1] - ringCentre(q)[1]);

  const below = citySolids();
  for (const { room, strip } of roomPieces(frame, concourse)) {
    if (room.type !== "passage") continue;
    for (const island of islands) {
      const part = clipRing(island, [strip[0] + .6, strip[1] - .6, -Infinity, Infinity]);
      if (part.length < 3 || ringArea(part) < .4) continue;
      const [cx, cz] = ringCentre(part), zs = part.map((p) => p[1]);
      flight(below, cx, slab, cz, Math.min(1.3, (Math.max(...zs) - Math.min(...zs)) * .7));
    }
  }

  const above = citySolids();
  for (const [a, c, d] of earClip(frame.rings[0] ?? [])) above.face([[a[0], slab + .006, a[1]], [c[0], slab + .006, c[1]], [d[0], slab + .006, d[1]]], BALLAST);
  for (const rail of map.rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const p = rail.points[i]!, q = rail.points[i + 1]!;
      if (inFootprint([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], b.rings)) track(above, local(p), local(q), slab);
    }
  }
  for (const island of islands) {
    for (const [a, c, d] of earClip(island)) above.face([[a[0], top, a[1]], [c[0], top, c[1]], [d[0], top, d[1]]], PLATFORM);
    island.forEach((p, j) => {
      const q = island[(j + 1) % island.length]!;
      above.face([[p[0], slab, p[1]], [q[0], slab, q[1]], [q[0], top, q[1]], [p[0], top, p[1]]], PLATFORM_SIDE);
    });
    shed(above, island, top);
  }
  // The map draws an island in sections; one label for each line of them, numbered out from the city side.
  const lines: Point2[][][] = [];
  for (const island of islands) {
    const line = lines.at(-1), z = ringCentre(island)[1];
    if (line && Math.abs(ringCentre(line.at(-1)!)[1] - z) < 2) line.push(island);
    else lines.push([island]);
  }
  if ((frame.layout.hall[0] + frame.layout.hall[1]) > 0) lines.reverse();
  const labels = lines.map((line, i) => {
    const [x, z] = ringCentre(line.reduce((best, island) => ringArea(island) > ringArea(best) ? island : best));
    return { name: "Platform " + (i + 1), at: [x, top + .3, z] as [number, number, number] };
  });
  return [{ faces: below.faces, labels: [] }, { faces: above.faces, labels }];
}

// A flight of steps rising along the passage toward the platform overhead.
function flight(m: CitySolids, x: number, y: number, z: number, width: number): void {
  for (let i = 0; i < 6; i++) m.box(x + (i - 2.5) * .34, y, z, .34, .16 * (i + 1), width, STEP);
  m.box(x, y + 1.05, z - width / 2 - .04, 2.1, .05, .05, COLUMN);
}

// One track between two plan points: its bed and two rails.
function track(m: CitySolids, p: Point2, q: Point2, y: number): void {
  const dx = q[0] - p[0], dz = q[1] - p[1], length = Math.hypot(dx, dz);
  if (length < .05) return;
  const yaw = Math.atan2(dz, dx), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, nx = -dz / length, nz = dx / length;
  m.box(mx, y + .008, mz, length + .02, .02, GAUGE * 4, BED, yaw);
  for (const side of [-1, 1]) m.box(mx + nx * GAUGE * side, y + .028, mz + nz * GAUGE * side, length + .02, .06, .06, RAIL, yaw);
}

// The train shed over an island: columns along its middle carrying a beam.
function shed(m: CitySolids, island: Point2[], y: number): void {
  const { u, v, lo, hi } = orientedBox(island), mid = (lo[1] + hi[1]) / 2, run = hi[0] - lo[0];
  if (run < 3) return;
  const at = (a: number): Point2 => [u[0] * a + v[0] * mid, u[1] * a + v[1] * mid], yaw = Math.atan2(u[1], u[0]);
  const count = Math.max(2, Math.round(run / 6));
  for (let i = 0; i < count; i++) {
    const [x, z] = at(lo[0] + 1 + (run - 2) * i / (count - 1));
    m.box(x, y, z, .16, 1.6, .16, COLUMN);
  }
  const [cx, cz] = at((lo[0] + hi[0]) / 2);
  m.box(cx, y + 1.6, cz, run - 1.6, .1, .14, COLUMN, yaw);
}

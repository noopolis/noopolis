// The places of a real-map Amsterdam drawn as solids: each one's real footprint (or its parts) raised to its
// mapped height, with a door where it meets the street. The view's backdrop draws every other building.
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { parcelSeed } from "../../../shared/layout/city-parcels.ts";
import { earClip, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import type { AmsterdamMap, MapBuilding } from "./amsterdam-map-data.ts";
import { GROUND_Y } from "./amsterdam-map-levels.ts";
import { drawWindows } from "./amsterdam-map-windows.ts";
import { amsterdamBrick } from "./skin-amsterdam.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const stone = "#d6cbb6", slate = "#3b3f45", door = "#2a3a30";

// Small houses with no flat roof mapped get a gable along their long side, rising from the eave.
function gable(b: MapBuilding): { box: ReturnType<typeof orientedBox>; rise: number } | null {
  const outer = b.rings[0] ?? [];
  if (!((b.use === "house" || b.use === "shop") && b.roof !== "flat" && ringArea(outer) < 140 && b.top > 2)) return null;
  const box = orientedBox(outer);
  return { box, rise: Math.min(2.2, (box.hi[1] - box.lo[1]) * .55) };
}

/** The height of a map building's walls: its top, less the gable a small house wears. */
export const eaveOf = (b: MapBuilding): number => b.top - (gable(b)?.rise ?? 0);

/** One map building's walls and roof. */
export function drawMapBuilding(m: CitySolids, b: MapBuilding, wall: Material, roof: Material = slate): void {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return;
  const roofed = gable(b), box = roofed?.box ?? null;
  const eave = b.top - (roofed?.rise ?? 0);
  for (const ring of b.rings) for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[(i + 1) % ring.length]!;
    m.face([[ax, b.base, az], [bx, b.base, bz], [bx, eave, bz], [ax, eave, az]], wall);
  }
  if (!box) {
    for (const [a, c, d] of earClip(outer)) m.face([[a[0], b.top, a[1]], [c[0], b.top, c[1]], [d[0], b.top, d[1]]], roof);
    return;
  }
  const { u, v, lo, hi } = box;
  const p = (a: number, c: number, y: number): Point3 => [u[0] * a + v[0] * c, y, u[1] * a + v[1] * c];
  const mid = (lo[1] + hi[1]) / 2;
  // The eave plate covers the footprint; the roof planes and gables stand on the oriented box.
  for (const [a, c, d] of earClip(outer)) m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], [d[0], eave, d[1]]], wall);
  m.face([p(lo[0], lo[1], eave), p(hi[0], lo[1], eave), p(hi[0], mid, b.top), p(lo[0], mid, b.top)], roof);
  m.face([p(lo[0], hi[1], eave), p(lo[0], mid, b.top), p(hi[0], mid, b.top), p(hi[0], hi[1], eave)], roof);
  for (const end of [lo[0], hi[0]]) m.face([p(end, lo[1], eave), p(end, hi[1], eave), p(end, mid, b.top)], wall);
  m.face([p(lo[0], mid, b.top + .06), p(hi[0], mid, b.top + .06), p(hi[0], mid, b.top - .02), p(lo[0], mid, b.top - .02)], stone);
}

/** A place's building, or its parts, tagged with the place id, with windows on the storeys at `levels` (its floors)
 * but by its street `door`. Returns the top of its roof. */
export function drawPlaceBuilding(m: CitySolids, map: AmsterdamMap, b: MapBuilding, id: string, levels?: readonly number[], door?: Point2): number {
  const seed = parcelSeed(id);
  const wall = b.use === "church" ? "#5b3a32" : b.use === "civic" ? "#c9bca3" : amsterdamBrick(seed);
  let top = b.top;
  m.tag(id);
  const pieces = b.parts?.length ? b.parts.map((index) => map.buildings[index]!) : [b];
  for (const piece of pieces) {
    drawMapBuilding(m, piece, wall, b.use === "church" ? "#3f4a4c" : slate);
    top = Math.max(top, piece.top);
  }
  drawWindows(m, map, b, pieces.map((piece) => ({ piece, eave: eaveOf(piece) })), levels, seed, door);
  return top;
}

/** The door on the facade at `at`, facing out along `normal`. */
export function drawDoor(m: CitySolids, at: Point2, normal: Point2, base: number): void {
  const along: Point2 = [-normal[1], normal[0]], out = .03, half = .3;
  const x = at[0] + normal[0] * out, z = at[1] + normal[1] * out;
  m.face([[x - along[0] * half, base, z - along[1] * half], [x + along[0] * half, base, z + along[1] * half],
    [x + along[0] * half, base + 1.05, z + along[1] * half], [x - along[0] * half, base + 1.05, z - along[1] * half]], door);
  m.face([[x - along[0] * (half + .08), base + 1.05, z - along[1] * (half + .08)], [x + along[0] * (half + .08), base + 1.05, z + along[1] * (half + .08)],
    [x + along[0] * (half + .08), base + 1.17, z + along[1] * (half + .08)], [x - along[0] * (half + .08), base + 1.17, z - along[1] * (half + .08)]], stone);
}

/** An open place (a square or garden): its ground, tagged so it can be picked, a hair under the map's ground, which
 *  draws its paving or grass over it. */
export function drawOpenGround(m: CitySolids, ring: readonly Point2[], id: string, paint: Material): void {
  m.tag(id);
  const y = GROUND_Y - .004;
  for (const [a, b, c] of earClip(ring)) m.face([[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]], paint);
}

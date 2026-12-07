// Finds society buildings in the base street mesh that stand between the camera and a focused
// agent or open cutaway floor so the painter fades them instead of occluding the target.
import type { Point2 } from "../../../shared/layout/footprint-geometry.ts";
import { floorFocusHull, prismHullOnce, prismOccludesFloor, rayOccludesPrism } from "../../../shared/layout/occluder-ray.ts";
import { fromOrigin, toWorld } from "../../../shared/layout/place-frame.ts";
import type { AxisView } from "../../../shared/layout/scene-camera.ts";
import type { BackdropFocus } from "../../../shared/three/city-mesh.ts";
import type { Span } from "../../../shared/three/scene-frame.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";

export interface StreetOccluders {
  readonly spans: readonly Span[];
  readonly ids: ReadonlySet<string>;
}

const emptyOccluders: StreetOccluders = { spans: [], ids: new Set() };
const rings = new WeakMap<StreetBuilding, readonly Point2[]>();

function footprintOf(building: StreetBuilding): readonly Point2[] {
  const cached = rings.get(building);
  if (cached) return cached;
  let ring: readonly Point2[];
  if (building.frame && (building.frame.rings[0]?.length ?? 0) >= 3) {
    const frame = building.frame;
    ring = (frame.rings[0] ?? []).map((p): Point2 => {
      const [x, , z] = toWorld(frame, fromOrigin(frame, p));
      return [x, z];
    });
  } else {
    const hw = building.shell.width / 2, hd = building.shell.depth / 2;
    ring = [
      [building.x - hw, building.z - hd],
      [building.x + hw, building.z - hd],
      [building.x + hw, building.z + hd],
      [building.x - hw, building.z + hd],
    ];
  }
  rings.set(building, ring);
  return ring;
}

/**
 * Returns the vertex spans and ids of society buildings (other than `openedId`) that stand between
 * the camera and `focus` (either its open cutaway floor or its focused agent point).
 */
export function occludingBuildings(
  buildings: ReadonlyMap<string, StreetBuilding>,
  view: AxisView,
  focus: BackdropFocus | null | undefined,
  openedId?: string | null,
): StreetOccluders {
  const subRegions = focus?.regions?.filter((r) => r.ring.length >= 3);
  if (!focus || (!subRegions?.length && focus.ring.length < 3 && !focus.agent)) return emptyOccluders;
  const targets = subRegions?.length
    ? subRegions.map((r) => ({ floor: r.floor, ...floorFocusHull(r.ring, r.floor, view) }))
    : focus.ring.length >= 3 ? [{ floor: focus.floor, ...floorFocusHull(focus.ring, focus.floor, view) }] : [];
  const spans: Span[] = [];
  const ids = new Set<string>();
  for (const building of buildings.values()) {
    if (building.id === openedId || building.kind === "park") continue;
    const { first, end, base, height } = building.shell;
    if (end <= first || height <= 0) continue;
    const low = base, high = base + height;
    const ring = footprintOf(building);
    const hull = prismHullOnce(ring, low, high, view);
    const blocksFloor = targets.some((t) => prismOccludesFloor(t.hull, t.floor, t.middle, [building.x, building.z], low, high, ring, view, hull));
    const blocksAgent = !!focus.agent && rayOccludesPrism(focus.agent, low, high, ring, view, 1.8);
    if (!blocksFloor && !blocksAgent) continue;
    spans.push([first, end]);
    ids.add(building.id);
  }
  return spans.length ? { spans, ids } : emptyOccluders;
}

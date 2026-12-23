// What lies on the altar while an offering or a service runs in a Pompeian sanctuary: bread, wine in a jug and a basket
// of fruit, in the shapes of the town's own goods. That gifts of food lay there is general Roman practice; the pieces
// and their places are inferred. Nothing at other times or out of view.
import { citySolids, type SceneCamera } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { basket, heap, jug, loaf } from "../layout/pompeii-amphitheatre-goods.ts";
import { TEMPLE_SITES, type TempleSite } from "../layout/pompeii-temple-sites.ts";
import { venueBuilding, VENUES, venueState } from "../layout/pompeii-venue-schedule.ts";

const white: readonly number[] = [1, 1, 1], SEEN_PX = 12;
let gifts: CityMesh | undefined;
/** The gifts in a row along x, round the middle of the altar's top. */
function giftsMesh(): CityMesh {
  if (gifts) return gifts;
  const m = citySolids(), shelf = { m, unit: 1 / M };
  basket(shelf, -0.42, 0, 0.04, 0.17, 0.15);
  heap(shelf, -0.42, 0.14, 0.04, 0.17, 0);
  loaf(shelf, -0.08, 0, 0.17, 0);
  loaf(shelf, 0.17, 0, 0.2, 1);
  jug(shelf, 0.46, 0, 0.08);
  gifts = asMesh(m);
  gifts.radius = 1;
  return gifts;
}

/** Where the gifts of a sanctuary lie, world units, and the direction of their row. */
export function offeringSpot(map: CityMap, site: TempleSite): { readonly at: readonly [number, number, number]; readonly turn: readonly [number, number] } | undefined {
  const b = venueBuilding(map, site.venue), { at: [u, v], top, long } = site.altar;
  if (!b) return undefined;
  const [x, z] = site.point(b, [u, v]), [ax, az] = site.point(b, long === "u" ? [u + 1, v] : [u, v + 1]), length = Math.hypot(ax - x, az - z);
  return { at: [x, site.floor(map, b, [u, v]) + top / M, z], turn: [(ax - x) / length, (az - z) / length] };
}

/** The gifts on the altars where a rite runs at this minute, for this camera. */
export function offeringItems(map: CityMap, minute: number, camera: SceneCamera): TrafficItem[] {
  if (map.city !== "pompeii") return [];
  return TEMPLE_SITES.flatMap((site): TrafficItem[] => {
    if (VENUES[site.venue]!.fills[venueState(site.venue, { minute, warm: true }).phase] === undefined) return [];
    const spot = offeringSpot(map, site);
    if (!spot) return [];
    const [x, y, z] = spot.at, p = camera.project([x, y, z]), q = camera.project([x + camera.right[0], y + camera.right[1], z + camera.right[2]]), px = Math.hypot(q.x - p.x, q.y - p.y);
    if (px < SEEN_PX || p.x < -px || p.y < -px || p.x > camera.w + px || p.y > camera.h + px) return [];
    return [{ mesh: giftsMesh(), at: [x, y, z], turn: spot.turn, scale: 1, step: 0, ink: white }];
  });
}

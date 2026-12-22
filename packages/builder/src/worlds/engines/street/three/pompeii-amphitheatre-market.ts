// The sellers' stands outside the Amphitheatre as they are drawn: one model for each kind of goods, with the carts
// that brought them, there on the hours of a show and nothing at other times or out of view.
import { citySolids, type Point, type SceneCamera } from "../../../shared/layout/index.ts";
import { renderLook } from "../../../core/index.ts";
import { asMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CARTS, drawStand, drawWallFoot, outsideShown, outsideSpot, STANDS, type Stand } from "../layout/pompeii-amphitheatre-outside.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreFrame, mToU } from "../layout/pompeii-amphitheatre-plan.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { mule, muleCart, MULE_AHEAD } from "./pompeii-mule-cart.ts";

const CLOTHS = ["#c9a57a", "#a8563f", "#d8ccb0", "#7d8a5c"] as const, white: readonly number[] = [1, 1, 1], SEEN_PX = 5, NEAR_PX = 40;
const models = new Map<string, CityMesh>();
function model(goods: Stand["goods"], cloth: string): CityMesh {
  let mesh = models.get(goods + cloth);
  if (!mesh) {
    const m = citySolids();
    drawStand(m, goods, cloth);
    models.set(goods + cloth, (mesh = asMesh(m)));
    mesh.radius = 1;
  }
  return mesh;
}

interface Placed { readonly at: Point; readonly turn: readonly [number, number] }
const placed = new WeakMap<CityMap, { readonly stands: readonly Placed[]; readonly carts: readonly Placed[] }>();
function layout(map: CityMap): { readonly stands: readonly Placed[]; readonly carts: readonly Placed[] } {
  const hit = placed.get(map);
  if (hit) return hit;
  const b = venueBuilding(map, AMPHITHEATRE), f = b && amphitheatreFrame(map, b);
  const put = (all: typeof CARTS): Placed[] => (f ? all.map(({ uv, faces }) => { const { at, heading } = outsideSpot(map, f, uv, faces); return { at, turn: [Math.cos(heading), Math.sin(heading)] }; }) : []);
  const all = { stands: put(STANDS), carts: put(CARTS) };
  placed.set(map, all);
  return all;
}

const grass = new WeakMap<CityMap, CityMesh>();
/** A metre of the grass covers this many pixels or it is not drawn. */
const GRASS_PX = 9;
/** The dry grass at the foot of the outer wall, in the detailed look and near enough to see a blade. */
export function wallFootItems(map: CityMap, camera: SceneCamera): TrafficItem[] {
  const b = map.city === "pompeii" && renderLook() === "detailed" ? venueBuilding(map, AMPHITHEATRE) : undefined;
  if (!b) return [];
  const f = amphitheatreFrame(map, b), eye = camera.perspective, long = mToU(P.outerMajorM / 2);
  const px = eye ? eye.focal / Math.max(eye.near, Math.hypot(eye.eye[0]! - f.cx, eye.eye[2]! - f.cz) - long, eye.eye[1]! - f.extY) : camera.scale;
  if (px < GRASS_PX * M) return [];
  let mesh = grass.get(map);
  if (!mesh) {
    const m = citySolids();
    drawWallFoot(m, map, f);
    grass.set(map, (mesh = asMesh(m)));
    mesh.radius = long + 1;
  }
  return [{ mesh, at: [f.cx, f.arenaY, f.cz], scale: 1, turn: [1, 0], step: 0, ink: white }];
}

/** The stands and the carts that brought them, for this camera at this minute. */
export function marketItems(map: CityMap, minute: number, camera: SceneCamera): TrafficItem[] {
  const shown = map.city === "pompeii" ? outsideShown(minute) : 0, out: TrafficItem[] = [];
  if (!shown) return out;
  const { stands, carts } = layout(map), see = ({ at: [x = 0, y = 0, z = 0] }: Placed): number => {
    const p = camera.project([x, y + 0.5, z]), q = camera.project([x + camera.right[0], y + 0.5 + camera.right[1], z + camera.right[2]]), px = Math.hypot(q.x - p.x, q.y - p.y);
    return px > SEEN_PX && p.x > -2 * px && p.x < camera.w + 2 * px && p.y > -2 * px && p.y < camera.h + 2 * px ? px : 0;
  };
  const faint = shown < 1 ? { alpha: shown } : {};
  stands.forEach((p, i) => { if (see(p)) out.push({ ...p, mesh: model(STANDS[i]!.goods, CLOTHS[i % CLOTHS.length]!), scale: 1, step: 0, ink: white, ...faint }); });
  carts.forEach((p, i) => {
    const px = see(p), [x = 0, y = 0, z = 0] = p.at;
    if (px) out.push({ ...p, mesh: muleCart(i), scale: PEOPLE_SCALE, step: 0, ink: white, ...faint }, { ...mule(i, px > NEAR_PX), at: [x + p.turn[0] * MULE_AHEAD, y, z + p.turn[1] * MULE_AHEAD], turn: p.turn, step: 0, ...faint });
  });
  return out;
}

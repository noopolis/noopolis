// The sellers' stands outside the Amphitheatre as they are drawn: one model for each kind of goods, with the carts
// that brought them, there on the hours of a show and nothing at other times or out of view.
import { citySolids, type CitySolids, type Point, type SceneCamera } from "../../../shared/layout/index.ts";
import { asMesh, bodyModels, horse, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CARTS, drawStand, outsideShown, outsideSpot, STANDS, type Stand } from "../layout/pompeii-amphitheatre-outside.ts";
import { amphitheatreFrame } from "../layout/pompeii-amphitheatre-plan.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";

const CLOTHS = ["#c9a57a", "#a8563f", "#d8ccb0", "#7d8a5c"] as const, white: readonly number[] = [1, 1, 1], SEEN_PX = 5;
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

/** Metres to the units of the animal models, which are drawn at the size of people. */
const k = 1 / (2.4 * PEOPLE_SCALE), WOOD = "#8a6a47", DARK = "#5f4630";
/** A two-wheeled farm cart behind a mule that stands and waits, facing +x: spoked wheels of wood, a pole, and what is
 * left of the load. */
function drawCart(m: CitySolids, load: number): void {
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, paint: string): void => { m.box(x * k, y * k, z * k, w * k, h * k, d * k, paint); };
  horse(m, 1.55 * k, 0, ["#6d5a49", "#7f6a55", "#57483c"][load % 3]);
  box(-0.75, 0.72, 0, 1.9, 0.07, 1.16, WOOD);
  for (const z of [-0.56, 0.56]) { box(-0.75, 0.95, z, 1.9, 0.12, 0.04, WOOD); box(-0.75, 1.15, z, 1.9, 0.1, 0.04, WOOD); for (const x of [-1.62, -0.75, 0.12]) box(x, 0.76, z, 0.06, 0.52, 0.06, DARK); }
  box(-1.68, 0.79, 0, 0.04, 0.4, 1.12, WOOD);
  box(-0.75, 0.6, 0, 0.1, 0.1, 1.5, DARK);
  // Two shafts to the yoke on the neck.
  for (const z of [-0.38, 0.38]) box(1.15, 0.86, z, 1.9, 0.07, 0.06, DARK);
  box(1.95, 0.9, 0, 0.08, 0.08, 0.86, DARK);
  for (const side of [-1, 1]) {
    const rim = (r: number, i: number, z: number): Point => [(-0.75 + r * Math.cos((i * Math.PI) / 8)) * k, (0.64 + r * Math.sin((i * Math.PI) / 8)) * k, z * k], z0 = side * 0.66, z1 = side * 0.75;
    for (let i = 0; i < 16; i++) {
      m.face([rim(0.64, i, z0), rim(0.64, i + 1, z0), rim(0.64, i + 1, z1), rim(0.64, i, z1)], "#4d4640", 0.9);
      m.face([rim(0.54, i, z0), rim(0.54, i + 1, z0), rim(0.54, i + 1, z1), rim(0.54, i, z1)], WOOD, 0.75);
      for (const z of [z0, z1]) m.face([rim(0.54, i, z), rim(0.54, i + 1, z), rim(0.64, i + 1, z), rim(0.64, i, z)], WOOD);
      if (i % 2) continue;
      const spoke = (r: number, wide: number): Point => { const t = (i * Math.PI) / 8, [x = 0, y = 0, z = 0] = rim(r, i, side * 0.71); return [x - Math.sin(t) * wide * k, y + Math.cos(t) * wide * k, z]; };
      m.face([spoke(0.05, -0.03), spoke(0.55, -0.03), spoke(0.55, 0.03), spoke(0.05, 0.03)], WOOD, 0.95);
    }
    box(-0.75, 0.55, side * 0.74, 0.18, 0.18, 0.14, DARK);
  }
  for (let i = 0; i < 3 + load; i++) {
    const x = -1.4 + (i % 4) * 0.42, z = i % 2 ? 0.26 : -0.24;
    if (load % 2) { box(x, 0.79, z, 0.36, 0.34, 0.4, "#a58a5a"); box(x, 1.13, z, 0.3, 0.05, 0.34, "#8f7647"); }
    else { box(x, 0.79, z, 0.38, 0.24, 0.42, "#c2b08a"); box(x + 0.03, 1.03, z, 0.26, 0.1, 0.3, "#b8a67f"); }
  }
}
function cart(load: number): CityMesh {
  const key = `cart/${load}/${!!bodyModels("far")}`;
  let mesh = models.get(key);
  if (!mesh) {
    const m = citySolids();
    drawCart(m, load);
    models.set(key, (mesh = asMesh(m)));
    mesh.radius = 2;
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

/** The stands and the carts that brought them, for this camera at this minute. */
export function marketItems(map: CityMap, minute: number, camera: SceneCamera): TrafficItem[] {
  const shown = map.city === "pompeii" ? outsideShown(minute) : 0, out: TrafficItem[] = [];
  if (!shown) return out;
  const { stands, carts } = layout(map), put = ({ at, turn }: Placed, scale: number, mesh: () => CityMesh): void => {
    const [x = 0, y = 0, z = 0] = at, p = camera.project([x, y + 0.5, z]), q = camera.project([x + camera.right[0], y + 0.5 + camera.right[1], z + camera.right[2]]), px = Math.hypot(q.x - p.x, q.y - p.y);
    if (px > SEEN_PX && p.x > -2 * px && p.x < camera.w + 2 * px && p.y > -2 * px && p.y < camera.h + 2 * px) out.push({ mesh: mesh(), at, scale, turn, step: 0, ink: white, ...(shown < 1 ? { alpha: shown } : {}) });
  };
  stands.forEach((p, i) => { put(p, 1, () => model(STANDS[i]!.goods, CLOTHS[i % CLOTHS.length]!)); });
  carts.forEach((p, i) => { put(p, PEOPLE_SCALE, () => cart(i)); });
  return out;
}

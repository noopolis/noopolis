// The ground round the Amphitheatre: dry grass at the foot of its wall and on
// a day of games the sellers' stands, the carts that brought them and a few soldiers at the entrances.
// Attested: stands with cloths, sellers and trees round the building in the painting of the riot of AD 59, and painted
// permits of the aediles for a seller's place. Inferred: how many, where each stands, the goods, the guards and the hours.
import type { CitySolids } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { AMPHITHEATRE_STAIRS, amphitheatreFrame, isCityWallBay, mToU, type AmphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { amphora, basket, cushion, heap, jug, loaf } from "./pompeii-amphitheatre-goods.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { NORTH_LINE, SOUTH_LINE, STAIR_STREETS } from "./pompeii-amphitheatre-ways-in.ts";
import { streetLevel } from "./pompeii-street-level.ts";
import { dressedId, hash01, type MovingPerson } from "./pompeii-venue-crowd.ts";
import type { Point3 } from "./street-path-types.ts";

type UV = readonly [number, number];
export interface Stand { readonly uv: UV; /** Which way the counter faces, radians in the building's own frame. */ readonly faces: number; readonly goods: "bread" | "wine" | "fruit" | "cushions" }
const TO_WALL = -Math.PI / 2;
export const STANDS: readonly Stand[] = [
  ...([[-66, 63.7, "wine"], [-57, 63.9, "bread"], [-46, 64.1, "fruit"], [-33, 64.4, "cushions"], [-25, 64.4, "wine"], [-5, 65.2, "bread"], [6.5, 63.9, "fruit"], [19, 65.2, "wine"], [31, 65.2, "cushions"], [43, 65.2, "bread"]] as const)
    .map(([u, v, goods]): Stand => ({ uv: [u, v], faces: TO_WALL, goods })),
  { uv: [-29, 54.3], faces: -TO_WALL, goods: "fruit" },
  { uv: [-73.5, 13.5], faces: Math.PI, goods: "bread" }, { uv: [-71, -11], faces: Math.PI, goods: "wine" },
];
/** Carts at rest with their animal, and which way it looks. */
export const CARTS: readonly { readonly uv: UV; readonly faces: number }[] = [
  { uv: [-69, 38], faces: 1.3 }, { uv: [-65.5, 43.6], faces: 1.45 }, { uv: [54, 67.4], faces: Math.PI }, { uv: [-67, 55.8], faces: 1.57 },
];
/** Soldiers by the ways in, looking outward. */
export const GUARDS: readonly { readonly uv: UV; readonly faces: number }[] = [
  { uv: [-75.6, 4.8], faces: Math.PI }, { uv: [-75.6, -4], faces: Math.PI }, { uv: [47.2, 46.6], faces: 1.6 }, { uv: [-40.8, 56.2], faces: 1.6 }, { uv: [21, 58], faces: 1.6 },
];
/** Minutes of the day the stands are up, and how long they and their people take to come into view: a blink. */
export const OUTSIDE_HOURS = { from: 785, to: 1085, fade: 0.005 } as const;
export const outsideShown = (minute: number): number => Math.max(0, Math.min(1, (minute - OUTSIDE_HOURS.from) / OUTSIDE_HOURS.fade, (OUTSIDE_HOURS.to - minute) / OUTSIDE_HOURS.fade));

/** A place outside on what is drawn there, and the world heading of a direction in the building's frame. */
export function outsideSpot(map: CityMap, f: AmphitheatreFrame, [u, v]: UV, faces: number): { at: Point3; heading: number } {
  const [x, z] = f.at(u, v), [ax, az] = f.at(u + Math.cos(faces), v + Math.sin(faces));
  return { at: [x, streetLevel(map, x, z) + 0.004, z], heading: Math.atan2(az - z, ax - x) };
}

const spots = new WeakMap<CityMap, Map<string, { readonly uv: UV; readonly at: Point3 }>>();
/** Where someone outside stands, looked up on the ground once for as long as they stay there. */
function standing(map: CityMap, f: AmphitheatreFrame, id: string, uv: UV): Point3 {
  let kept = spots.get(map);
  if (!kept) spots.set(map, (kept = new Map()));
  let spot = kept.get(id);
  if (!spot || spot.uv[0] !== uv[0] || spot.uv[1] !== uv[1]) kept.set(id, (spot = { uv, at: outsideSpot(map, f, uv, 0).at }));
  return spot.at;
}
const SPELL_MIN = 7;
/** Sellers behind their counters, people who stop there for a while, and the guards. */
export function outsidePeople(map: CityMap, b: MapBuilding, minute: number, emit: (person: MovingPerson) => void): void {
  const shown = outsideShown(minute);
  if (!shown) return;
  const f = amphitheatreFrame(map, b), put = (id: string, uv: UV, faces: number, activity: string, alpha = 1): void => {
    const du = Math.cos(faces), dv = Math.sin(faces);
    emit({ id, at: standing(map, f, id, uv), heading: Math.atan2(f.uz * du + f.vz * dv, f.ux * du + f.vx * dv), activity, alpha: Math.min(shown, alpha) });
  };
  STANDS.forEach(({ uv: [u, v], faces }, i) => {
    const c = Math.cos(faces), s = Math.sin(faces), from = (ahead: number, aside: number): UV => [u + c * ahead - s * aside, v + s * ahead + c * aside];
    put(cast(`amphitheatre.stand.${i}`, "seller"), from(-0.85, 0.2), faces, "talking");
    for (const k of [0, 1, 2]) {
      const time = minute / SPELL_MIN + hash01(`${i}.${k}`), spell = Math.floor(time), into = (time - spell) * SPELL_MIN;
      if (hash01(`stand.${i}.${k}.${spell}`) < 0.55) put(cast(`amphitheatre.buyer.${i}.${k}.${spell % 3}`, "buyer"), from(1.05 + 0.2 * hash01(`${k}.${spell}`), (k - 1) * 0.8), faces + Math.PI + (k - 1) * 0.35, k === 1 ? "talking" : "browsing", Math.min(into, SPELL_MIN - into) / OUTSIDE_HOURS.fade);
    }
  });
  GUARDS.forEach(({ uv, faces }, i) => { put(cast(`amphitheatre.guard.${i}`, "guard"), uv, faces + 0.3 * Math.sin(minute * 0.4 + i), "scanning"); });
}
const DRESS = { seller: ["tunica-poor", "tunica-opifex"], buyer: ["tunica-citizen", "tunica-opifex", "worker-cloak", "tunica-femina"], guard: ["miles-sagum"] } as const;
const names = new Map<string, string>();
function cast(base: string, role: keyof typeof DRESS): string {
  let id = names.get(base);
  if (!id) names.set(base, (id = role === "buyer" ? dressedId(base, DRESS.buyer) : dressedId(base, DRESS[role], "man")));
  return id;
}

/** One stand round its own middle, facing +x: a board on trestles under a cloth on four poles, with its goods. */
export function drawStand(m: CitySolids, goods: Stand["goods"], cloth: string): void {
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, paint: string): void => { m.box(mToU(x), mToU(y), mToU(z), mToU(w), mToU(h), mToU(d), paint); };
  for (const x of [-0.32, 0.32]) for (const z of [-0.95, 0, 0.95]) box(x, -0.1, z, 0.07, 0.9, 0.07, "#5b412b");
  box(0, 0.78, 0, 0.86, 0.06, 2.2, "#8a6a47");
  for (const [x, top] of [[-0.95, 2.35], [0.95, 2.05]] as const) for (const z of [-1.2, 1.2]) box(x, -0.1, z, 0.06, top + 0.1, 0.06, "#6d4d32");
  // The cloth hangs a little between its poles and over the front edge.
  const at = (x: number, z: number): Point3 => [mToU(x), mToU(2.2 - x * 0.158 - 0.16 * Math.cos((z / 1.25) * Math.PI / 2) * Math.cos((x / 1.05) * Math.PI / 2)), mToU(z)], xs = [-1.05, -0.35, 0.35, 1.05], zs = [-1.25, -0.42, 0.42, 1.25];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) m.face([at(xs[i]!, zs[k]!), at(xs[i + 1]!, zs[k]!), at(xs[i + 1]!, zs[k + 1]!), at(xs[i]!, zs[k + 1]!)], cloth, 0.95 + 0.05 * (k % 2));
  for (let k = 0; k < 3; k++) { const [p, q] = [at(1.05, zs[k]!), at(1.05, zs[k + 1]!)], drop = mToU(0.2 + 0.05 * (k % 2)); m.face([p, q, [q[0], q[1] - drop, q[2]], [p[0], p[1] - drop, p[2]]], cloth, 0.86); }
  const y = 0.84, shelf = { m, unit: 1 / M };
  if (goods === "bread") {
    for (let i = 0; i < 12; i++) loaf(shelf, -0.27 + (i % 3) * 0.26, y, -0.86 + Math.floor(i / 3) * 0.26 + (i % 3) * 0.03, i);
    basket(shelf, 0.02, y, 0.62, 0.27, 0.2);
    for (let i = 0; i < 6; i++) loaf(shelf, 0.02 + (i < 5 ? 0.13 * Math.cos(i * 1.26) : 0), y + (i < 5 ? 0.17 : 0.24), 0.62 + (i < 5 ? 0.13 * Math.sin(i * 1.26) : 0), i);
  } else if (goods === "wine") {
    for (let i = 0; i < 7; i++) jug(shelf, i % 2 ? 0.16 : -0.14, y, -0.9 + i * 0.29, i);
    // The amphorae stand on their spikes in a rail beside the board, for they do not stand alone.
    for (let i = 0; i < 3; i++) amphora(shelf, 0.72, 0, -0.62 + i * 0.42, i);
    for (const h of [0.34, 0.6]) box(0.72, h, -0.2, 0.05, 0.05, 1.5, "#6d4d32");
    for (const z of [-0.95, 0.55]) box(0.72, -0.1, z, 0.06, 0.76, 0.06, "#6d4d32");
  } else if (goods === "fruit") for (let i = 0; i < 6; i++) {
    const x = i % 2 ? 0.2 : -0.21, z = -0.78 + Math.floor(i / 2) * 0.72 + (i % 2) * 0.1;
    basket(shelf, x, y, z, 0.19, 0.14);
    heap(shelf, x, y + 0.13, z, 0.19, i + (i >> 1));
  } else for (let i = 0; i < 9; i++) cushion(shelf, -0.2 + (i % 2) * 0.42, y + Math.floor(i / 6) * 0.12, -0.72 + (Math.floor(i / 2) % 3) * 0.66, 0.4, 0.13, ["#8e3b32", "#c7b48d", "#5f6f4c", "#b88a45"][i % 4]!);
}

/** Everything that keeps people outside to their way: nothing is put within this of a line they walk, metres. */
const CLEAR_M = 1.7;
function clearOfWays(u: number, v: number): boolean {
  const near = (line: readonly UV[]): boolean => line.some((q, i) => {
    if (!i) return false;
    const p = line[i - 1]!, du = q[0] - p[0], dv = q[1] - p[1], t = Math.max(0, Math.min(1, ((u - p[0]) * du + (v - p[1]) * dv) / (du * du + dv * dv)));
    return Math.hypot(u - p[0] - du * t, v - p[1] - dv * t) < CLEAR_M;
  });
  return !near(NORTH_LINE) && !near(SOUTH_LINE) && !Object.values(STAIR_STREETS).some(near) && !AMPHITHEATRE_STAIRS.some((s) => near([s.footUV, s.topUV]));
}

const STRAW = ["#b3a26a", "#9c9560", "#c4b27a", "#8c8a57"] as const;
/** Dry grass in tufts along the foot of the wall, where no one treads and rain runs off; round the middle of the arena. */
export function drawWallFoot(m: CitySolids, map: CityMap, f: AmphitheatreFrame): void {
  for (let i = 0; i < 900; i++) {
    const r = hash01(`tuft.${i}`), q = hash01(`tuft.${i}`, 3), bay = i * (60 / 900), theta = (bay / 60) * Math.PI * 2, clump = hash01(`clump.${i >> 3}`);
    if (isCityWallBay(Math.round(bay) % 60) || clump < 0.35) continue;
    const radial = 34.75 + r * r * 1.5, u = (66.8 / 2 + radial) * Math.cos(theta), v = (35.1 / 2 + radial) * Math.sin(theta);
    if (!clearOfWays(u, v)) continue;
    const [wx, wz] = f.at(u, v), x = wx - f.cx, z = wz - f.cz, y = streetLevel(map, wx, wz) - f.arenaY - 0.01, tall = 0.14 + 0.34 * q * clump, paint = STRAW[i % STRAW.length]!;
    // A tuft is a dozen narrow blades that lean out from its middle.
    for (let k = 0; k < 11; k++) {
      const a = r * 6 + k * 2.4, c = Math.cos(a), s = Math.sin(a), at = mToU(0.02 + 0.012 * k), lean = mToU(tall * (0.25 + 0.05 * (k % 5))), w = mToU(0.014), top = y + mToU(tall * (0.65 + 0.12 * (k % 4)));
      m.face([[x + c * at + s * w, y, z + s * at - c * w], [x + c * at - s * w, y, z + s * at + c * w], [x + c * (at + lean), top, z + s * (at + lean)]], paint, 0.8 + 0.08 * (k % 4));
    }
  }
}

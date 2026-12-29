// Places the shops of the open map along the fronts of a city: packages/registry/cities/<city>/shops.json.
// Run: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-shops.ts [berlin] [cache folder]
// Only the kind of a shop is kept, never its name. A shop takes the wall nearest to it that looks at a street, and shares
// that wall with its neighbours; two neighbours never get the same kind and variant.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { berlinSociety } from "../src/simulation/cities/index.ts";
import { loadStreetData } from "../src/worlds/contract/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { inFootprint, SHOP_VARIANTS, shopCode, type Point2, type ShopKind } from "../src/worlds/shared/layout/index.ts";

const KINDS: Readonly<Record<ShopKind, string>> = {
  cafe: "cafe bakery ice_cream confectionery pastry coffee tea chocolate deli cheese",
  restaurant: "restaurant fast_food food_court",
  bar: "bar pub nightclub biergarten hookah_lounge",
  salon: "hairdresser beauty massage tattoo nails hairdresser_supply",
  pharmacy: "pharmacy chemist cosmetics optician medical_supply perfumery hearing_aids herbalist",
  clothes: "clothes shoes boutique bag tailor fashion fashion_accessories sports second_hand fabric jewelry watches leather outdoor",
  grocer: "supermarket convenience kiosk alcohol wine tobacco newsagent greengrocer butcher beverages variety_store department_store farm frozen_food health_food",
  goods: "books gift florist toys stationery electronics mobile_phone telecommunication bicycle hardware antiques copyshop computer hifi music musical_instrument photo video_games games craft pet pottery houseware doityourself erotic cannabis e-cigarette lottery bookmaker party",
  gallery: "gallery art furniture interior_decoration lighting carpet kitchen bed bathroom_furnishing curtain frame design",
  office: "bank post_office estate_agent travel_agency insurance coworking dry_cleaning laundry rental money_lender ticket funeral_directors",
  vacant: "vacant",
};
const kindOf = new Map(Object.entries(KINDS).flatMap(([kind, words]) => words.split(" ").map((word) => [word, kind as ShopKind] as const)));
/** Half of the widest front of a shop, in units. */
const HALF: Partial<Record<ShopKind, number>> = { grocer: 3.4, restaurant: 3, clothes: 3 };
const OPEN_MAP = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
/** How far a shop's point may lie behind its wall, and how far a street may lie from it, in units. */
const REACH = 13, STREET = 14;

interface Found { type: string; id: number; tags: Record<string, string>; lat?: number; lon?: number; center?: { lat: number; lon: number } }
async function shopsOf(bbox: string, cache: string): Promise<Found[]> {
  const file = path.join(cache, "shops.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as Found[];
  const data = `[out:json][timeout:120][bbox:${bbox}];(nwr["shop"];nwr["amenity"];nwr["tourism"="gallery"];nwr["office"];);out tags center;`;
  for (const url of OPEN_MAP) {
    const response = await fetch(url, { method: "POST", body: new URLSearchParams({ data }), headers: { "User-Agent": "city-map-bake/1.0" }, signal: AbortSignal.timeout(150_000) }).catch(() => null);
    if (!response?.ok) continue;
    const found = (await response.json() as { elements: Found[] }).elements.filter(({ tags }) => wordOf(tags));
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, JSON.stringify(found));
    return found;
  }
  throw new Error("The open map does not answer.");
}
function wordOf(tags: Record<string, string>): ShopKind | undefined {
  return [tags["shop"], tags["amenity"], tags["tourism"], tags["office"]].flatMap((words) => words?.split(";") ?? []).map((word) => kindOf.get(word.trim())).find(Boolean);
}

interface Wall { ring: number; at: number; far: number }
const [city = "berlin", cache = `.local/shops/${city}`] = process.argv.slice(2);
if (city !== "berlin") throw new Error("No shops are baked for " + city);
await loadStreetData(berlinSociety());
const home = path.resolve(import.meta.dirname, "../../registry/cities", city), map = cityMap(city), plane = cityProjection(parseCityDefinition(JSON.parse(readFileSync(path.join(home, "city.json"), "utf8")), city).map.origin), [west, east, north, south] = map.bounds;
const found = await shopsOf([...plane.unproject(west, south), ...plane.unproject(east, north)].map((v) => v.toFixed(5)).join(","), cache);

// The outer rings of all houses that stand on the ground, by place.
const CELL = 24, key = (x: number, z: number): string => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
const rings: { points: Point2[]; ends: number[] }[] = [], ringsNear = new Map<string, number[]>(), streets = new Map<string, [Point2, Point2][]>();
const put = <T>(index: Map<string, T[]>, [x, z]: Point2, one: T): void => { const k = key(x, z), list = index.get(k); if (!list) index.set(k, [one]); else if (list.at(-1) !== one) list.push(one); };
const near = <T>(index: Map<string, T[]>, [x, z]: Point2): Set<T> => new Set([-CELL, 0, CELL].flatMap((dx) => [-CELL, 0, CELL].flatMap((dz) => index.get(key(x + dx, z + dz)) ?? [])));
for (const { rings: [ring], base, use, hidden, outline } of map.buildings) {
  if (!ring || ring.length < 3 || base > .5 || hidden || outline || use === "church") continue;
  const points = ring.map(([x, z]): Point2 => [x, z]), ends = [0];
  points.forEach(([x, z], i) => { const [nx, nz] = points[(i + 1) % points.length]!; ends.push(ends[i]! + Math.hypot(nx - x, nz - z)); });
  rings.push({ points, ends });
  points.forEach((p) => put(ringsNear, p, rings.length - 1));
}
const along = (a: Point2, b: Point2, step: number): Point2[] => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
for (const { kind, points } of map.ways) if (kind !== "service" && kind !== "cycleway") for (let i = 1; i < points.length; i++) for (const p of along(points[i - 1]!, points[i]!, CELL / 2)) put(streets, p, [points[i - 1]!, points[i]!] as [Point2, Point2]);
const foot = ([x, z]: Point2, [ax, az]: Point2, [bx, bz]: Point2): [t: number, far: number] => {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(1e-9, dx * dx + dz * dz)));
  return [t, Math.hypot(ax + dx * t - x, az + dz * t - z)];
};
const outward = (points: Point2[], i: number): Point2 => {
  const [ax, az] = points[i]!, [bx, bz] = points[(i + 1) % points.length]!, long = Math.hypot(bx - ax, bz - az) || 1, n: Point2 = [(bz - az) / long, (ax - bx) / long];
  return inFootprint([(ax + bx) / 2 + n[0] * .05, (az + bz) / 2 + n[1] * .05], [points]) ? [-n[0], -n[1]] : n;
};

function wallOf(p: Point2): Wall | null {
  let best: Wall | null = null, least = Infinity;
  const houses = [...near(ringsNear, p)], roads = [...near(streets, p)];
  for (const r of houses) {
    const { points, ends } = rings[r]!;
    for (let i = 0; i < points.length; i++) {
      const [t, far] = foot(p, points[i]!, points[(i + 1) % points.length]!), long = ends[i + 1]! - ends[i]!;
      if (far > REACH || long < .3 || far >= least) continue;
      const [ax, az] = points[i]!, [bx, bz] = points[(i + 1) % points.length]!, at: Point2 = [ax + (bx - ax) * t, az + (bz - az) * t], out = outward(points, i), before: Point2 = [at[0] + out[0], at[1] + out[1]];
      const street = Math.min(...roads.map(([c, d]) => foot(at, c, d)[1])), score = far + .5 * street;
      if (street > STREET || score >= least || houses.some((h) => inFootprint(before, [rings[h]!.points]))) continue;
      least = score;
      best = { ring: r, at: ends[i]! + long * t, far };
    }
  }
  return best;
}

const placed = new Map<number, { kind: ShopKind; at: number }[]>(), tally: Record<string, number> = {};
for (const { tags, lat, lon, center } of found) {
  const kind = wordOf(tags), level = tags["level"], at = center ?? { lat: lat!, lon: lon! };
  if (!kind || level && !level.split(/[;,-]/).includes("0") && level !== "0") continue;
  const wall = wallOf(plane.project(at.lat, at.lon) as Point2);
  if (!wall) { tally["no wall"] = (tally["no wall"] ?? 0) + 1; continue; }
  placed.set(wall.ring, [...placed.get(wall.ring) ?? [], { kind, at: wall.at }]);
  tally[kind] = (tally[kind] ?? 0) + 1;
}

const fronts: number[] = [];
let last = "";
for (const [r, list] of [...placed].sort(([a], [b]) => a - b)) {
  const { points, ends } = rings[r]!, round = ends.at(-1)!;
  list.sort((a, b) => a.at - b.at || a.kind.localeCompare(b.kind));
  // Shops one over the other in the map stand side by side.
  for (let i = 1; i < list.length; i++) list[i]!.at = Math.max(list[i]!.at, list[i - 1]!.at + 1.5);
  list.forEach(({ kind, at }, i) => {
    const half = HALF[kind] ?? 2.1, before = i ? (at - list[i - 1]!.at) / 2 : half, after = i + 1 < list.length ? (list[i + 1]!.at - at) / 2 : half;
    let variant = (r * 7 + i * 5 + Math.round(at)) % SHOP_VARIANTS;
    if (last === kind + variant) variant = (variant + 1) % SHOP_VARIANTS;
    last = kind + variant;
    const from = Math.max(0, at - Math.min(half, before)), to = Math.min(round, at + Math.min(half, after));
    const own = ends.findIndex((end, e) => e > 0 && at <= end) - 1, facing = outward(points, Math.max(0, own));
    for (let e = 0; e < points.length; e++) {
      const s = Math.max(from, ends[e]!), t = Math.min(to, ends[e + 1]!), long = ends[e + 1]! - ends[e]!;
      if (t - s < .2) continue;
      const [ax, az] = points[e]!, [bx, bz] = points[(e + 1) % points.length]!, out = outward(points, e);
      // A shop does not reach round the corner into the yard.
      if (out[0] * facing[0] + out[1] * facing[1] < .5) continue;
      const p = (d: number): Point2 => [ax + (bx - ax) * (d - ends[e]!) / long, az + (bz - az) * (d - ends[e]!) / long];
      // The house lies to the left of the way.
      const [first, second] = (bz - az) * out[0] - (bx - ax) * out[1] < 0 ? [p(s), p(t)] : [p(t), p(s)];
      fronts.push(shopCode(kind, variant), ...[...first, ...second].map((v) => Math.round(v * 10)));
    }
  });
}
const file = path.join(home, "shops.json");
writeFileSync(file, JSON.stringify({ version: 1, source: "OpenStreetMap contributors (ODbL)", fronts }) + "\n");
console.log(tally, fronts.length / 5, "fronts", (readFileSync(file).length / 1024).toFixed(0), "KB");

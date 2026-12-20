// A society laid onto part of a city's map (docs/cities.md, "Moving a society to another area"): the area it is
// confined to, the share of it each district settles around, and which free building suits a place there: one of its
// kind (homes in houses, worship in churches, schools and halls in civic buildings, trade in shops) that holds its
// rooms. Everything here is worked out from the map and the society alone, so the same inputs give the same world.
import { CITY_UNIT, insideRing, type CityArea, type MapArea } from "@noopolis/model";
import type { CityPlace } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding, MapCover } from "./city-map-data.ts";
import { ringArea, ringCentre } from "./city-map-plane.ts";
import type { City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

/** The ring a society's map area covers, in scene units. */
export function areaRing(city: City, area: MapArea): Point2[] {
  if ("polygon" in area) return area.polygon.map((point) => city.projection.point(point));
  const found = city.areas.find((candidate) => candidate.id === area.area && candidate.ring.length >= 3);
  if (!found) throw Error(city.definition.name + " has no area " + area.area + ".");
  return found.ring;
}

/** A city's areas that a map holds: late/outer ones only when the map reaches past its core/inner box, and staged ones only when listed in `map.districts`. */
export function areasOn(city: City, map: Pick<CityMap, "bounds" | "core" | "inner" | "districts">): readonly CityArea[] {
  const [l, r, n, f] = map.bounds, [cl = l, cr = r, cn = n, cf = f] = map.core ?? [], [il = l, ir = r, iN = n, iF = f] = map.inner ?? [];
  const pastCore = l < cl || r > cr || n < cn || f > cf, pastInner = l < il || r > ir || n < iN || f > iF;
  const active = new Set(map.districts ?? []);
  return city.areas.filter((area) => (pastCore || !area.late) && (pastInner || !area.outer) && (!area.stage || active.has(area.stage)));
}

export const insideArea = (ring: readonly Point2[], p: Point2): boolean => insideRing(p, ring);

/** Where each district settles inside the area: the area's buildings in order along its longer side, cut into one
 *  share a district, each district at the middle of its share. */
export function districtShares(map: CityMap, ring: readonly Point2[], districts: readonly string[], usable: (b: MapBuilding) => boolean):
  Map<string, Point2> {
  const [l, r, n, f] = ring.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
    [Infinity, -Infinity, Infinity, -Infinity]);
  const inside = map.buildingsNear((l + r) / 2, (n + f) / 2, Math.max(r - l, f - n) / 2 + 1)
    .filter((b) => usable(b) && insideRing(b.centre, ring)).map((b) => b.centre);
  const axis = r - l >= f - n ? 0 : 1, sorted = inside.sort((a, b) => a[axis] - b[axis] || a[1 - axis]! - b[1 - axis]!);
  const shares = new Map<string, Point2>(), count = Math.max(1, districts.length);
  districts.forEach((id, i) => {
    const part = sorted.slice(Math.floor(i * sorted.length / count), Math.floor((i + 1) * sorted.length / count));
    shares.set(id, part.length ? ringCentre(part) : ringCentre([...ring]));
  });
  return shares;
}

// A room's least floor area, in square units (about 12 square metres).
const ROOM = 12 / (CITY_UNIT * CITY_UNIT);
// A storey's height in units: what a mapped height holds.
const STOREY = 3.1 / CITY_UNIT;

/** The floor a building offers: its footprint times its storeys. */
export const floorArea = (b: MapBuilding): number => ringArea(b.rings[0] ?? []) * Math.max(1, Math.floor(b.top / STOREY));

/** Whether a building holds a place's rooms. */
export const holdsRooms = (place: CityPlace, b: MapBuilding): boolean =>
  floorArea(b) >= Math.max(1, place.plan.floors.flat().length) * ROOM;

// The mapped building use each place use is most at home in.
const preferred: Readonly<Record<string, string>> = {
  temple: "church", church: "church", school: "civic", library: "civic", museum: "civic", "city-hall": "civic", clinic: "civic",
  hospital: "civic", cafe: "shop", market: "shop", bank: "shop", cinema: "shop", press: "shop", shop: "shop", depot: "works",
  workshop: "works", house: "house",
};

/** Whether a building is of the kind a place's use is most at home in. */
export const suits = (place: CityPlace, b: MapBuilding): boolean => (preferred[place.use] ?? "shop") === b.use;

/** The open ground an open place (a park, a square) takes inside the area: the nearest free one of some size. */
export function openGround(map: CityMap, ring: readonly Point2[], at: Point2, taken: ReadonlySet<MapCover>): MapCover | undefined {
  const open = new Set(["grass", "garden", "square", "playground", "trees"]);
  return map.cover.filter((cover) => open.has(cover.kind) && !taken.has(cover) && ringArea(cover.rings[0] ?? []) > 40
    && insideRing(ringCentre(cover.rings[0] ?? []), ring))
    .map((cover, index) => ({ cover, index, d: Math.hypot(ringCentre(cover.rings[0] ?? [])[0] - at[0], ringCentre(cover.rings[0] ?? [])[1] - at[1]) }))
    .sort((a, b) => a.d - b.d || a.index - b.index)[0]?.cover;
}

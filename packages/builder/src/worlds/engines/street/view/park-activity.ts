import type { TrafficPose } from "../../../shared/three/index.ts";
import { boxCells, inFootprint } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { groundSurfaceY } from "../layout/city-ground-level.ts";
import { boxOf, nearestOnRing } from "../layout/city-map-plane.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
import { ancientNight } from "../three/ancient-night.ts";
import { hasAncientNight } from "../three/ancient-props.ts";
import { squareObstacles } from "./crowd-ground.ts";
import type { StreetScene } from "../layout/street-scene.ts";

export function outdoorAreas(city: StreetScene): CrowdPlaceArea[] {
  const areas: CrowdPlaceArea[] = [];
  let obstructed: ReturnType<typeof squareObstacles>;
  for (const building of city.buildings.values()) {
    if (building.kind !== "park") continue;
    const y = building.stay?.[1] ?? building.entrance[1] ?? 0.33;
    let x = building.x, z = building.z;
    let halfW = Math.max(2, building.shell.width * 0.42), halfD = Math.max(2, building.shell.depth * 0.42);
    if (building.openRing && building.openRing.length >= 3) {
      obstructed ??= squareObstacles(city);
      let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
      for (const [px, pz] of building.openRing) {
        if (px < l) l = px;
        if (px > r) r = px;
        if (pz < n) n = pz;
        if (pz > f) f = pz;
      }
      x = (l + r) / 2;
      z = (n + f) / 2;
      halfW = Math.max(2, (r - l) / 2);
      halfD = Math.max(2, (f - n) / 2);
    }
    const seats = (city.bleachers ?? []).filter((seat) => Math.abs(seat.x - x) <= halfW + 8 && Math.abs(seat.z - z) <= halfD + 8);
    const closed = building.openRing && city.mapCity && city.mapCity !== "pompeii" ? beside(city.mapCity) : undefined;
    const block = obstructed ?? (city.mapCity === "rome" ? closed : undefined);
    areas.push({ id: building.id, x, y, z, halfW, halfD,
      ...(building.rest?.length && { rest: building.rest }),
      ...(building.openRing && { ring: building.openRing, ...(block && { obstructed: block, ...(block === closed && { walled: walledBy(city.mapCity!) }) }) }),
      ...(building.openRing && city.mapCity && { rise: riseFrom(city.mapCity, y) }),
      ...(closed && { closed }),
      ...(building.parkBenches && { benches: building.parkBenches }), ...(seats.length ? { seats } : {}) });
  }
  return areas;
}

const riseFrom = (city: string, baseY: number) => (px: number, pz: number): number => {
  const map = cityMap(city);
  return map.hasTerrain ? groundSurfaceY(map, px, pz) - baseY : 0;
};

/** The same places while a closed bowl has no show: its house is shut, but open steps such as those of Times Square stay. */
export const withoutShowSeats = (areas: readonly CrowdPlaceArea[]): CrowdPlaceArea[] =>
  areas.map((area) => area.seats?.some((seat) => seat.shell) ? { ...area, seats: area.seats.filter((seat) => !seat.shell) } : area);

/** Whether a group standing here would reach a house, the steps round the Colosseum, a fountain basin, water, tree or brazier. */
const GROUP = 2, STEPS = 5;
type SpotObstacle = readonly [x: number, z: number, r2: number];
const spotGridCache = new WeakMap<CityMap, (x: number, z: number) => readonly SpotObstacle[]>();

function ancientSpotObstacles(map: CityMap): (x: number, z: number) => readonly SpotObstacle[] {
  let grid = spotGridCache.get(map);
  if (!grid) {
    const items: SpotObstacle[] = [];
    const push = (x: number, z: number, rM: number): void => {
      const r = rM / CITY_UNIT;
      items.push([x, z, r * r]);
    };
    for (const t of map.trees) push(t[0], t[1], 0.75);
    for (const f of map.furniture) if (f.kind !== "crossing") push(f.at[0], f.at[1], 0.85);
    if (hasAncientNight(map.city)) {
      for (const l of ancientNight(map).lamps) if (l.kind === "fire-basket") push(l.at[0], l.at[1], 0.9);
    }
    const meta = map.buildings.find((b) => b.name === "Meta Sudans");
    if (meta) push(meta.centre[0], meta.centre[1], 8.8);
    grid = boxCells(items, ([x, z, r2]) => { const r = Math.sqrt(r2); return [x - r, x + r, z - r, z + r]; }, 8);
    spotGridCache.set(map, grid);
  }
  return grid;
}

const waterBoxCache = new WeakMap<CityMap, readonly { box: readonly [number, number, number, number]; rings: CityMap["water"][number] }[]>();
function boxedWater(map: CityMap) {
  let list = waterBoxCache.get(map);
  if (!list) {
    list = map.water.filter((r) => r[0]?.length).map((rings) => ({ box: boxOf(rings[0]!), rings }));
    waterBoxCache.set(map, list);
  }
  return list;
}

const reachOf = (b: MapBuilding): number => b.name === "Amphitheatrum Flavium" ? STEPS : GROUP;
const standsThere = (b: MapBuilding): boolean => !b.outline && !b.hidden && !!b.rings[0];
/** How far round a spot `beside` is true because of one house alone: to its wall from within, and the reach beyond it. */
const walledBy = (city: string) => (x: number, z: number): number => cityMap(city).buildingsNear(x, z, STEPS).filter(standsThere).reduce((most, b) => {
  const inside = inFootprint([x, z], b.rings), walls = b.rings.map((ring) => nearestOnRing([x, z], ring).distance);
  // A courtyard is open ground, so with one the way to the nearest wall is all that is sure.
  return Math.max(most, !inside ? reachOf(b) - walls[0]! : b.rings.length > 1 ? Math.min(...walls) : walls[0]! + reachOf(b));
}, 0);

const beside = (city: string) => {
  const map = cityMap(city);
  const ancient = hasAncientNight(city);
  const waters = ancient ? boxedWater(map) : undefined;
  const spots = ancient ? ancientSpotObstacles(map) : undefined;
  return (x: number, z: number): boolean => {
    if (map.buildingsNear(x, z, STEPS).some((b) => standsThere(b)
      && (inFootprint([x, z], b.rings) || nearestOnRing([x, z], b.rings[0]!).distance < reachOf(b)))) {
      return true;
    }
    if (waters) {
      for (let i = 0; i < waters.length; i++) {
        const { box, rings } = waters[i]!;
        if (x >= box[0] && x <= box[1] && z >= box[2] && z <= box[3] && inFootprint([x, z], rings)) return true;
      }
    }
    if (spots) {
      for (const [ox, oz, r2] of spots(x, z)) {
        const dx = x - ox, dz = z - oz;
        if (dx * dx + dz * dz < r2) return true;
      }
    }
    return false;
  };
};

function wallsOf(city: string): (x: number, z: number) => boolean {
  let obstacles: SidewalkObstacles | undefined;
  return (x, z) => (obstacles ??= new SidewalkObstacles([], cityMap(city))).inBuilding(x, z);
}

// Building-wall clearance predicate for sloped ancient streets so lateral sidewalk spread never embeds a walker in a facade.
export function ancientWallBlock(city: StreetScene): ((x: number, z: number) => boolean) | undefined {
  if (city.mapCity !== "pompeii") return undefined;
  return wallsOf(city.mapCity);
}

// One of the two park benches has room beside it for a companion. The dog is
// decorative, not a population member. Never replace a named resident's pet.
export function parkDog(id: string, at: ArrayLike<number>, scale: number, alpha: number, groundAt?: (x: number, z: number) => number): TrafficPose {
  const heading = at[3]!, dx = at[0]! + Math.sin(heading) * .85, dz = at[2]! - Math.cos(heading) * .85;
  return { id: "park-dog." + id, mode: "walk", companionDog: true, scale, alpha,
    at: [dx, groundAt ? groundAt(dx, dz) : at[1]!, dz],
    heading: heading + .35, moving: false };
}

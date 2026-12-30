import type { TrafficPose } from "../../../shared/three/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { groundSurfaceY } from "../layout/city-ground-level.ts";
import { nearestOnRing } from "../layout/city-map-plane.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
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
      ...(building.openRing && { ring: building.openRing, ...(block && { obstructed: block }) }),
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

/** Whether a group standing here would reach a house, or the steps round the foot of the Colosseum: spots keep clear of both. */
const GROUP = 2, STEPS = 5;
const beside = (city: string) => (x: number, z: number): boolean => {
  const map = cityMap(city);
  return map.buildingsNear(x, z, STEPS).some((b) => !b.outline && !b.hidden && !!b.rings[0]
    && (inFootprint([x, z], b.rings) || nearestOnRing([x, z], b.rings[0]).distance < (b.name === "Amphitheatrum Flavium" ? STEPS : GROUP)));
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

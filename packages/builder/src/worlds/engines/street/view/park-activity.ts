import { renderLook } from "../../../core/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { carriagewayBlock } from "../layout/street-carriageway.ts";
import { StrollRoom } from "../layout/street-stroll.ts";

export function outdoorAreas(city: StreetScene): CrowdPlaceArea[] {
  const areas: CrowdPlaceArea[] = [];
  for (const building of city.buildings.values()) {
    if (building.kind !== "park") continue;
    const y = building.stay?.[1] ?? building.entrance[1] ?? 0.33;
    let x = building.x, z = building.z;
    let halfW = Math.max(2, building.shell.width * 0.42), halfD = Math.max(2, building.shell.depth * 0.42);
    if (building.openRing && building.openRing.length >= 3) {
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
    areas.push({ id: building.id, x, y, z, halfW, halfD,
      ...(building.rest?.length && { rest: building.rest }),
      ...(building.openRing && { ring: building.openRing }),
      ...(building.parkBenches && { benches: building.parkBenches }), ...(seats.length ? { seats } : {}) });
  }
  return areas;
}

/** The same places while a closed bowl has no show: its house is shut, but open steps such as those of Times Square stay. */
export const withoutShowSeats = (areas: readonly CrowdPlaceArea[]): CrowdPlaceArea[] =>
  areas.map((area) => area.seats?.some((seat) => seat.shell) ? { ...area, seats: area.seats.filter((seat) => !seat.shell) } : area);

// Building-wall clearance predicate for sloped ancient streets so lateral sidewalk spread never embeds a walker in a facade.
export function ancientWallBlock(city: StreetScene): ((x: number, z: number) => boolean) | undefined {
  if (city.mapCity !== "pompeii") return undefined;
  let obstacles: SidewalkObstacles | undefined;
  return (x: number, z: number): boolean => (obstacles ??= new SidewalkObstacles([], cityMap("pompeii"))).inBuilding(x, z);
}

/** Rome in the Detailed look: people stroll over the whole walk, but not into the street or a house. */
export function romanStroll(city: StreetScene, roads: Parameters<typeof carriagewayBlock>[0]): () => StrollRoom | undefined {
  let room: StrollRoom | undefined;
  return () => {
    if (city.mapCity !== "rome" || renderLook() !== "detailed") return undefined;
    if (!room) {
      // The test for a carriageway keeps a wide berth; a walk needs only a step from the kerb.
      const obstacles = new SidewalkObstacles([], cityMap("rome")), street = carriagewayBlock(roads.map((road) => ({ points: road.points, halfWidth: road.halfWidth - .6 })));
      room = new StrollRoom((x, z) => street(x, z) || obstacles.inBuilding(x, z));
    }
    return room;
  };
}

// One of the two park benches has room beside it for a companion. The dog is
// decorative, not a population member. Never replace a named resident's pet.
export function parkDog(id: string, at: ArrayLike<number>, scale: number, alpha: number): TrafficPose {
  const heading = at[3]!;
  return { id: "park-dog." + id, mode: "walk", companionDog: true, scale, alpha,
    at: [at[0]! + Math.sin(heading) * .85, at[1]!, at[2]! - Math.cos(heading) * .85],
    heading: heading + .35, moving: false };
}

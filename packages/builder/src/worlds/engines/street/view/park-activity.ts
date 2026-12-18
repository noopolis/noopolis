import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
import type { StreetScene } from "../layout/street-scene.ts";

export function outdoorAreas(city: StreetScene): CrowdPlaceArea[] {
  const areas: CrowdPlaceArea[] = [];
  for (const building of city.buildings.values()) {
    if (building.kind !== "park") continue;
    const y = building.stay?.[1] ?? building.entrance[1] ?? 0.33;
    const halfW = Math.max(2, building.shell.width * 0.42), halfD = Math.max(2, building.shell.depth * 0.42);
    const seats = (city.bleachers ?? []).filter((seat) => Math.abs(seat.x - building.x) <= halfW + 8 && Math.abs(seat.z - building.z) <= halfD + 8);
    areas.push({ id: building.id, x: building.x, y, z: building.z, halfW, halfD,
      ...(building.rest?.length && { rest: building.rest }),
      ...(building.parkBenches && { benches: building.parkBenches }), ...(seats.length ? { seats } : {}) });
  }
  return areas;
}

// One of the two park benches has room beside it for a companion. The dog is
// decorative, not a population member. Never replace a named resident's pet.
export function parkDog(id: string, at: ArrayLike<number>, scale: number, alpha: number): TrafficPose {
  const heading = at[3]!;
  return { id: "park-dog." + id, mode: "walk", companionDog: true, scale, alpha,
    at: [at[0]! + Math.sin(heading) * .85, at[1]!, at[2]! - Math.cos(heading) * .85],
    heading: heading + .35, moving: false };
}

// Lightweight DOM-free summary of a real city's traffic profile and transit network, read directly
// from city.json and areas.geo.json without loading the city's multi-megabyte baked map.json.
import { projectBehavior, type BehaviorCatalog, type CityDefinition, type Society } from "@noopolis/model";
import { areaRing } from "./city-map-area.ts";
import { ringArea } from "./city-map-plane.ts";
import { cityOfProject } from "./city-registry.ts";
import { resolveCityTrafficProfile, type CityTrafficProfile } from "./city-traffic-config.ts";

export type CityTransitLine = NonNullable<CityDefinition["transport"]["lines"]>[number];

export interface CitySummaryInfo {
  readonly cityId: string;
  readonly areaRatio: number;
  readonly traffic: CityTrafficProfile | null;
  readonly transportLines: readonly CityTransitLine[];
  readonly regionalTrains: number;
}

export function citySummaryInfo(project: Society, behaviorCatalog: Pick<BehaviorCatalog, "preset">): CitySummaryInfo | undefined {
  const city = cityOfProject(project);
  if (!city) return undefined;
  let areaRatio = 1;
  if (project.mapArea?.crop) {
    const extent = city.areas.find((area) => area.role === "extent" && area.ring.length >= 3);
    if (extent) {
      try {
        const crop = areaRing(city, project.mapArea);
        areaRatio = Math.max(0.01, Math.min(1, ringArea(crop) / Math.max(1, ringArea(extent.ring))));
      } catch {
        areaRatio = 1;
      }
    }
  }
  const behavior = projectBehavior(project, behaviorCatalog.preset);
  const traffic = resolveCityTrafficProfile(city.id, behavior, areaRatio < 0.99 ? areaRatio : undefined);
  return {
    cityId: city.id,
    areaRatio,
    traffic,
    transportLines: city.definition.transport.lines ?? [],
    regionalTrains: city.definition.transport.trains?.count ?? 0,
  };
}

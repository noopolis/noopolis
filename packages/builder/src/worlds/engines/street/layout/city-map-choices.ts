// The real buildings a new group can move into on a city's map, for the add form's building list: homes for a
// household, workplaces for a team or an organization. Each is named the way a visitor would find it (its mapped name,
// or what it is and the street it stands on, in its neighbourhood) and listed nearest the society's places first.
// What a group chooses is saved as `mapBuilding` and taken first when the map is laid out (city-map-sites.ts).
import { CITY_UNIT, type Society } from "@noopolis/model";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { insideArea, areaRing } from "./city-map-area.ts";
import { cityMapLaidOut, cityMapLayout, projectMap } from "./city-map-layout.ts";
import { lineIndex, ringArea, ringCentre } from "./city-map-plane.ts";
import { mapBuildingTitle } from "./city-map-visit.ts";
import type { Point2 } from "./street-path-types.ts";

export type BuildingWant = "home" | "work";

export interface BuildingChoice {
  index: number;
  // "Canal house", or the building's mapped name.
  title: string;
  // The street it stands on and its neighbourhood, when known.
  street?: string | undefined;
  area?: string | undefined;
  storeys: number;
  // What the map says it is used for: a house is a home.
  use: string;
  // Distance from the society's places, in units.
  distance: number;
}

const STOREY = 3.1 / CITY_UNIT;
const fits: Record<BuildingWant, (b: MapBuilding) => boolean> = {
  home: (b) => b.use === "house",
  work: (b) => b.use === "civic" || b.use === "shop" || b.use === "works" || (b.use === "house" && ringArea(b.rings[0] ?? []) > 60),
};

// Every candidate of a map, named, worked out once per map and want: the street index is the costly part.
const named = new WeakMap<CityMap, Map<BuildingWant, Omit<BuildingChoice, "distance">[]>>();

function candidates(map: CityMap, want: BuildingWant, areas: { name: string; ring: Point2[] }[]): Omit<BuildingChoice, "distance">[] {
  const byWant = named.get(map) ?? new Map<BuildingWant, Omit<BuildingChoice, "distance">[]>();
  named.set(map, byWant);
  const known = byWant.get(want);
  if (known) return known;
  const streets = map.ways.filter((way) => way.name);
  const near = lineIndex(streets.map((way) => way.points));
  const list = map.buildings.filter((b) => b.partOf === undefined && !b.hidden && b.top > 3 && fits[want](b)).map((b) => {
    let street: string | undefined;
    for (const reach of [12, 30]) {
      const hit = near.near(b.centre, reach);
      if (hit) { street = streets[hit.line]?.name; break; }
    }
    const area = areas.find((each) => insideArea(each.ring, b.centre))?.name;
    return { index: b.index, title: mapBuildingTitle(map, b), street, area, use: b.use, storeys: Math.max(1, Math.round((b.top - b.base) / STOREY)) };
  });
  byWant.set(want, list);
  return list;
}

/** The free buildings of a design's city map that suit `want`, nearest its places first, at most `limit` of them;
 *  `query` keeps those whose name, street or neighbourhood holds it. The map must be loaded (loadStreetData). */
export function mapBuildingChoices(project: Society, want: BuildingWant, query = "", limit = 60): BuildingChoice[] {
  const { city, map } = projectMap(project);
  const ring = project.mapArea && areaRing(city, project.mapArea);
  const areas = city.areas.filter((area) => area.role === "neighbourhood" && area.ring.length >= 3)
    .concat(city.areas.filter((area) => area.role === "district" && area.ring.length >= 3));
  const layout = cityMapLaidOut(project) ? cityMapLayout(project) : undefined;
  const taken = new Set(layout?.skip ?? []);
  for (const site of layout?.sites.values() ?? []) if (site.building) taken.add(site.building.index);
  const placed = layout ? [...layout.sites.values()].map((site) => ringCentre(site.ring)) : [];
  const [x, z] = placed.length ? ringCentre(placed) : ring ? ringCentre(ring) : city.arrival;
  const needle = query.trim().toLowerCase();
  const found: BuildingChoice[] = [];
  for (const each of candidates(map, want, areas)) {
    const b = map.buildings[each.index];
    if (!b || taken.has(b.index) || (ring && !insideArea(ring, b.centre))) continue;
    if (needle && ![each.title, each.street, each.area].some((text) => text?.toLowerCase().includes(needle))) continue;
    found.push({ ...each, distance: Math.hypot(b.centre[0] - x, b.centre[1] - z) });
  }
  return found.sort((a, b) => a.distance - b.distance || a.index - b.index).slice(0, limit);
}

/** How a building choice reads in a list: "Canal house on Prinsengracht, Jordaan". */
export const buildingLabel = (choice: Pick<BuildingChoice, "title" | "street" | "area">): string =>
  choice.title + (choice.street && choice.street !== choice.title ? " on " + choice.street : "") + (choice.area ? ", " + choice.area : "");

/** The choice a building of a design's map makes, for showing a saved or clicked building. */
export function mapBuildingChoice(project: Society, index: number): BuildingChoice | undefined {
  const { city, map } = projectMap(project);
  const b = map.buildings[index];
  if (!b) return undefined;
  const areas = city.areas.filter((area) => (area.role === "neighbourhood" || area.role === "district") && area.ring.length >= 3);
  const near = lineIndex(map.ways.filter((way) => way.name).map((way) => way.points));
  const streets = map.ways.filter((way) => way.name);
  const hit = near.near(b.centre, 30);
  return {
    index, title: mapBuildingTitle(map, b), use: b.use, street: hit ? streets[hit.line]?.name : undefined,
    area: areas.find((each) => insideArea(each.ring, b.centre))?.name, storeys: Math.max(1, Math.round((b.top - b.base) / STOREY)), distance: 0,
  };
}

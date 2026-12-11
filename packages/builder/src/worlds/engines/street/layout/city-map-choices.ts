// The real buildings a new group can move into on a city's map, for the building list and for choosing one on the map:
// homes for a household, workplaces for a team or an organization. Each reads the way a visitor finds it: its address
// ("Pijlsteeg 7"), or what it is and the numbered house it stands by, in its neighbourhood, listed nearest the society's
// places first. What a group chooses is saved as `mapBuilding` and taken first when the map is laid out (city-map-sites.ts).
import { CITY_UNIT, type Society } from "@noopolis/model";
import { homely, streetNumbers, type StreetNumbers } from "./city-map-addresses.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { insideArea, areaRing } from "./city-map-area.ts";
import { cityMapLaidOut, cityMapLayout, projectMap } from "./city-map-layout.ts";
import { lineIndex, ringArea, ringCentre } from "./city-map-plane.ts";
import { mapBuildingTitle } from "./city-map-visit.ts";
import type { City } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

export type BuildingWant = "home" | "work";

export interface BuildingChoice {
  index: number;
  // "Canal house", or the building's mapped name.
  title: string;
  // The street it stands on, and its house number there when it fronts it.
  street?: string | undefined;
  number?: number | undefined;
  // The address of the nearest numbered house on its street, for a building without a number of its own.
  near?: string | undefined;
  area?: string | undefined;
  storeys: number;
  // What the map says it is used for: a house is a home.
  use: string;
  // What kind of place it is, in words ("Shop or cafe"), for a building known by its mapped name.
  kind: string;
  // Distance from the society's places, in units.
  distance: number;
}

type Named = Omit<BuildingChoice, "distance" | "number" | "near">;

const STOREY = 3.1 / CITY_UNIT;
const fits: Record<BuildingWant, (b: MapBuilding) => boolean> = {
  home: (b) => b.use === "house",
  work: (b) => b.use === "civic" || b.use === "shop" || b.use === "works" || (b.use === "house" && ringArea(b.rings[0] ?? []) > 60),
};
const storeysOf = (b: MapBuilding): number => Math.max(1, Math.round((b.top - b.base) / STOREY));
// A workplace's kind in the words a visitor uses: the map knows a shop, not whether it sells bread or coffee.
const kindWordsOf: Readonly<Record<string, string>> = { shop: "Shop or cafe", civic: "Office or public building" };
// Its title (its mapped name, else its kind) and its kind.
function described(map: CityMap, b: MapBuilding): Pick<BuildingChoice, "title" | "kind"> {
  const { name, ...unnamed } = b, kind = kindWordsOf[b.use] ?? mapBuildingTitle(map, unnamed);
  return { title: name ?? kind, kind };
}

const neighbourhoods = (city: City): { name: string; ring: Point2[] }[] =>
  city.areas.filter((area) => area.role === "neighbourhood" && area.ring.length >= 3)
    .concat(city.areas.filter((area) => area.role === "district" && area.ring.length >= 3));

// Every candidate of a map, named, worked out once per map and want: the street index is the costly part.
const named = new WeakMap<CityMap, Map<BuildingWant, Named[]>>();

function candidates(map: CityMap, want: BuildingWant, city: City): Named[] {
  const byWant = named.get(map) ?? new Map<BuildingWant, Named[]>();
  named.set(map, byWant);
  const known = byWant.get(want);
  if (known) return known;
  const streets = map.ways.filter((way) => way.name), areas = neighbourhoods(city);
  const near = lineIndex(streets.map((way) => way.points));
  const list = map.buildings.filter((b) => b.partOf === undefined && !b.hidden && b.top > 3 && fits[want](b)).map((b) => {
    let street: string | undefined;
    for (const reach of [12, 30]) {
      const hit = near.near(b.centre, reach);
      if (hit) { street = streets[hit.line]?.name; break; }
    }
    const area = areas.find((each) => insideArea(each.ring, b.centre))?.name;
    return { index: b.index, ...described(map, b), street, area, use: b.use, storeys: storeysOf(b) };
  });
  byWant.set(want, list);
  return list;
}

// Its own number on its street, else the address of the nearest numbered house on that street.
function addressed(map: CityMap, numbers: StreetNumbers, choice: Named): Pick<BuildingChoice, "number" | "near"> {
  const b = map.buildings[choice.index], street = choice.street;
  if (!b || !street) return {};
  const own = homely(b) ? numbers.numberOn(street, b) : undefined;
  if (own) return { number: own };
  const close = map.buildingsNear(b.centre[0], b.centre[1], 40).filter((other) => other !== b && homely(other))
    .sort((p, q) => Math.hypot(p.centre[0] - b.centre[0], p.centre[1] - b.centre[1]) - Math.hypot(q.centre[0] - b.centre[0], q.centre[1] - b.centre[1]));
  for (const other of close) {
    const number = numbers.numberOn(street, other);
    if (number) return { near: street + " " + number };
  }
  return {};
}

// The kinds of place a search may name, by the map use that holds them: the map knows a shop, not whether it is a cafe.
const kindWords: [RegExp, string][] = [
  [/^(caf|bar|restaurant|bak|shop|store|market|grocer|boutique)/, "shop"],
  [/^(school|office|town hall|library|clinic|hospital|public|civic|bank)/, "civic"],
  [/^(workshop|factory|warehouse|works|studio|garage)/, "works"],
  [/^(home|house|apartment|flat)/, "house"],
];
const kindOf = (needle: string): string | undefined => kindWords.find(([words]) => words.test(needle))?.[1];

// A search for "Pijlsteeg 7": the street part and the number.
const numberedQuery = (needle: string): { street: string; number: number } | undefined => {
  const match = /^(.*\S)\s+(\d+)$/.exec(needle);
  return match ? { street: match[1]!, number: Number(match[2]) } : undefined;
};

/** The free buildings of a design's city map that suit `want`, nearest its places first, at most `limit` of them;
 *  `query` keeps those whose address, name, street or neighbourhood holds it, or whose kind it names ("cafe", "school");
 *  `near`, a map building, lists those nearest it first.
 *  The map must be loaded (loadStreetData). */
export function mapBuildingChoices(project: Society, want: BuildingWant, query = "", limit = 60, near?: number): BuildingChoice[] {
  const { city, map } = projectMap(project), numbers = streetNumbers(map, city.numbering);
  const space = freeSpace(project, city), free = space.free;
  // Nearest a chosen building ("near the bakery"), else nearest the society's places.
  const [x, z] = (near === undefined ? undefined : map.buildings[near]?.centre) ?? space.centre;
  const needle = query.trim().toLowerCase(), numbered = numberedQuery(needle), kind = kindOf(needle);
  const found: (Named & { distance: number })[] = [];
  for (const each of candidates(map, want, city)) {
    const b = map.buildings[each.index];
    if (!b || !free(b)) continue;
    const matches = !needle || each.use === kind || [each.title, each.street, each.area].some((text) => text?.toLowerCase().includes(needle))
      || (!!numbered && !!each.street?.toLowerCase().includes(numbered.street) && homely(b)
        && String(numbers.numberOn(each.street, b) ?? "").startsWith(String(numbered.number)));
    if (matches) found.push({ ...each, distance: Math.hypot(b.centre[0] - x, b.centre[1] - z) });
  }
  return found.sort((a, b) => a.distance - b.distance || a.index - b.index).slice(0, limit)
    .map((each) => ({ ...each, ...addressed(map, numbers, each) }));
}

// Which buildings are still free (no place took them, inside the society's area) and where its places gather.
function freeSpace(project: Society, city: City): { free: (b: MapBuilding) => boolean; centre: Point2 } {
  const ring = project.mapArea && areaRing(city, project.mapArea);
  const layout = cityMapLaidOut(project) ? cityMapLayout(project) : undefined;
  const taken = new Set(layout?.skip ?? []);
  for (const site of layout?.sites.values() ?? []) if (site.building) taken.add(site.building.index);
  const placed = layout ? [...layout.sites.values()].map((site) => ringCentre(site.ring)) : [];
  return {
    free: (b) => !taken.has(b.index) && (!ring || insideArea(ring, b.centre)),
    centre: placed.length ? ringCentre(placed) : ring ? ringCentre(ring) : city.arrival,
  };
}

/** The map indexes of every free building that suits `want`, for choosing one on the map itself. */
export function freeMapBuildings(project: Society, want: BuildingWant): ReadonlySet<number> {
  const { city, map } = projectMap(project), { free } = freeSpace(project, city);
  return new Set(candidates(map, want, city).filter((each) => free(map.buildings[each.index]!)).map((each) => each.index));
}

/** How a building choice reads first: its address, else what it is by the nearest address, else what it is. */
export const buildingLabel = (choice: Pick<BuildingChoice, "title" | "street" | "number" | "near">): string =>
  choice.street && choice.number ? choice.street + " " + choice.number
    : choice.near ? choice.title + " by " + choice.near
      : choice.title + (choice.street && choice.street !== choice.title ? " on " + choice.street : "");

/** How far a building is, in metres, rounded as a walker reads it. */
export const buildingDistance = (choice: Pick<BuildingChoice, "distance">): string => {
  const metres = choice.distance * CITY_UNIT;
  return metres < 100 ? Math.max(10, Math.round(metres / 10) * 10) + " m" : Math.round(metres / 50) * 50 + " m";
};

/** The line under a building's label: what it is (its name, when the label is its address, and its kind), its
 *  neighbourhood and its floors. */
export const buildingDetail = (choice: Pick<BuildingChoice, "title" | "kind" | "street" | "number" | "area" | "storeys">): string =>
  [choice.street && choice.number ? choice.title : undefined, choice.kind !== choice.title ? choice.kind : undefined, choice.area,
    choice.storeys + (choice.storeys === 1 ? " floor" : " floors")].filter(Boolean).join(" · ");

/** The choice a building of a design's map makes, for showing a saved or clicked building. */
export function mapBuildingChoice(project: Society, index: number): BuildingChoice | undefined {
  const { city, map } = projectMap(project);
  const b = map.buildings[index];
  if (!b) return undefined;
  const streets = map.ways.filter((way) => way.name), hit = lineIndex(streets.map((way) => way.points)).near(b.centre, 30);
  const choice: Named = {
    index, ...described(map, b), use: b.use, street: hit ? streets[hit.line]?.name : undefined,
    area: neighbourhoods(city).find((each) => insideArea(each.ring, b.centre))?.name, storeys: storeysOf(b),
  };
  return { ...choice, ...addressed(map, streetNumbers(map, city.numbering), choice), distance: 0 };
}

/** The map building a place of a design stands in, once its layout is worked out (no layout is worked out here). */
export function placedBuilding(project: Society, id: string): number | undefined {
  return cityMapLaidOut(project) ? cityMapLayout(project).sites.get(id)?.building?.index : undefined;
}

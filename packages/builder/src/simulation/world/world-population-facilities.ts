import { cityLayout } from "../../worlds/contract/index.ts";
import { teamFields, landmarkKind, type Society } from "@noopolis/model";
import { identities } from "./world-population-placement.ts";
import { FACILITIES, isRecord, type CityDistrict, type CityFacilities, type Facility, type FacilityChoices,
  type IdentityIssuer, type PopulationInfo } from "./world-types.ts";

export { FACILITIES };
export const VENUE_FACILITIES = ["mall", "restaurant", "cafe", "cinema", "gym", "clinic", "grocery"] as const;
export type VenueFacility = (typeof VENUE_FACILITIES)[number];
export const DIRECT_BUILDING_KINDS = ["house", "workplace", "cafe", "cinema", "gym", "clinic", "grocery", "park"] as const;
export type DirectBuildingKind = (typeof DIRECT_BUILDING_KINDS)[number];
const isFacility = (key: string): key is Facility => FACILITIES.some(facility => facility === key);

export function installedCityFacilities(project: Society, city: boolean): CityFacilities {
  const park = !!project.outdoorPlaces?.some(place => place.kind === "park");
  const candidate = city && project.teams.some(team => landmarkKind(project, team) === "school");
  const places = candidate || city ? [...cityLayout(project).places.values()] : [];
  const school = !!candidate && places.some(place => place.kind === "school");
  const venue = (use: string) => !!city && places.some(place => place.use === use);
  return {
    school, park,
    mall: venue("mall"), restaurant: venue("restaurant"),
    cafe: venue("cafe"), cinema: venue("cinema"), gym: venue("gym"),
    clinic: venue("clinic"), grocery: venue("grocery"),
  };
}

export function requestedCityFacilities(choices: unknown, info: PopulationInfo): FacilityChoices {
  if (choices === undefined) return {};
  if (!isRecord(choices) || Object.entries(choices).some(([key, selected]) => !isFacility(key) || typeof selected !== "boolean"))
    throw Error("Choose a valid city place for this society.");
  const missing: FacilityChoices = {};
  for (const [key, selected] of Object.entries(choices)) if (selected && isFacility(key) && !info.facilities[key]) missing[key] = true;
  if (Object.keys(missing).length && !info.supportsHouses) throw Error("City places belong to a society with a city view.");
  return missing;
}

// Visitor venues for the leisure and everyday plugs.
const venues: Record<VenueFacility, { use: VenueFacility; name: (where: string | undefined, roman: boolean) => string }> = {
  mall: { use: "mall", name: (where, roman) => where ? where + (roman ? " Market Hall" : " Arcade") : roman ? "Forum Market Hall" : "City Arcade" },
  restaurant: { use: "restaurant", name: (where, roman) => where ? where + (roman ? " Taberna" : " Kitchen") : roman ? "Forum Taberna" : "Corner Kitchen" },
  cafe: { use: "cafe", name: (where, roman) => where ? where + (roman ? " Thermopolium" : " Cafe") : roman ? "Forum Thermopolium" : "Corner Cafe" },
  cinema: { use: "cinema", name: (where, roman) => where ? where + (roman ? " Odeon" : " Cinema") : roman ? "Forum Odeon" : "Grand Cinema" },
  gym: { use: "gym", name: (where, roman) => where ? where + (roman ? " Palaestra" : " Gym") : roman ? "Forum Palaestra" : "City Gym" },
  clinic: { use: "clinic", name: (where, roman) => where ? where + (roman ? " Valetudinarium" : " Clinic") : roman ? "Forum Valetudinarium" : "Neighborhood Clinic" },
  grocery: { use: "grocery", name: (where, roman) => where ? where + (roman ? " Macellum" : " Grocery") : roman ? "Forum Macellum" : "Corner Grocery" },
};

function primaryDistrict(project: Society) {
  const layout = cityLayout(project), districts = [...layout.districts.values()];
  const size = (d: CityDistrict) => d.places.filter(place => place.kind === "house").length;
  const location = districts.reduce<CityDistrict | undefined>((first, next) => !first || size(next) > size(first) ? next : first, undefined);
  return { layout, parent: project.teams.find(team => team.id === location?.id) };
}

export function installCityFacilities(project: Society, requested: FacilityChoices, named: IdentityIssuer): Partial<Record<Facility, string>> {
  if (!FACILITIES.some(key => requested[key])) return {};
  // Match the neighborhood that has the most homes. A simple city can use
  // its root; a province-based world puts the site inside an actual town.
  const { layout, parent } = primaryDistrict(project);
  const roman = layout.architecture === "roman";
  const installed: Partial<Record<Facility, string>> = {};
  if (requested.school) {
    const base = parent ? parent.name + " School" : roman ? "Forum School" : "Neighborhood School";
    const { id, name } = named("school", n => n === 1 ? base : base + " " + n);
    project.teams.push({ ...teamFields(id, name, parent?.id || null, "green"), groupType: "Organization", mapSymbol: "school" });
    installed.school = id;
  }
  if (requested.park) {
    const base = parent ? parent.name + (roman ? " Gardens" : " Park") : roman ? "Forum Gardens" : "Community Park";
    const { id, name } = named("park", n => n === 1 ? base : base + " " + n);
    project.outdoorPlaces = [...(project.outdoorPlaces || []), { id, name, kind: "park", district: parent?.id || project.id }];
    installed.park = id;
  }
  for (const key of VENUE_FACILITIES) if (requested[key]) {
    const venue = venues[key], base = venue.name(parent?.name, roman);
    const { id, name } = named(key, n => n === 1 ? base : base + " " + n);
    project.teams.push({ ...teamFields(id, name, parent?.id || null, "coral"), groupType: "Organization", mapSymbol: "office",
      buildingUse: venue.use, ...(parent && { cityDistrict: parent.id }) });
    installed[key] = id;
  }
  return installed;
}

export interface DirectPlacementResult {
  project: Society;
  placedId: string;
  placedName: string;
  districtName: string;
}

// Places a single building or park directly into the focused district (or primary district) for Edit mode.
export function placeCityBuilding(project: Society, kind: DirectBuildingKind, focusId?: string | null): DirectPlacementResult {
  const next = structuredClone(project);
  const { layout, parent: fallback } = primaryDistrict(next);
  const focusedDistrict = focusId
    ? next.teams.find(team => team.id === focusId && layout.districts.has(team.id))
      ?? next.teams.find(team => team.id === layout.places.get(focusId)?.district)
    : undefined;
  const parent = focusedDistrict ?? fallback;
  const roman = layout.architecture === "roman";
  const named = identities(next);
  const districtName = parent?.name || next.name;

  if (kind === "park") {
    const base = parent ? parent.name + (roman ? " Gardens" : " Park") : roman ? "Forum Gardens" : "Community Park";
    const { id, name } = named("park", n => n === 1 ? base : base + " " + n);
    next.outdoorPlaces = [...(next.outdoorPlaces || []), { id, name, kind: "park", district: parent?.id || next.id }];
    return { project: next, placedId: id, placedName: name, districtName };
  }
  if (kind === "house") {
    const base = parent ? parent.name + (roman ? " Domus" : " House") : roman ? "Domus" : "Townhouse";
    const { id, name } = named("home", n => n === 1 ? base : base + " " + n);
    next.teams.push({ ...teamFields(id, name, parent?.id || null, "gold"), groupType: "Household", mapSymbol: "house" });
    return { project: next, placedId: id, placedName: name, districtName };
  }
  if (kind === "workplace") {
    const base = parent ? parent.name + " Office" : "City Office";
    const { id, name } = named("workplace", n => n === 1 ? base : base + " " + n);
    next.teams.push({
      ...teamFields(id, name, parent?.id || null, "blue"),
      groupType: "Organization",
      mapSymbol: "office",
      buildingUse: "office",
      ...(parent && { cityDistrict: parent.id }),
    });
    return { project: next, placedId: id, placedName: name, districtName };
  }
  const venue = venues[kind];
  const base = venue.name(parent?.name, roman);
  const { id, name } = named(kind, n => n === 1 ? base : base + " " + n);
  next.teams.push({
    ...teamFields(id, name, parent?.id || null, "coral"),
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: venue.use,
    ...(parent && { cityDistrict: parent.id }),
  });
  return { project: next, placedId: id, placedName: name, districtName };
}

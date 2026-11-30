import { cityLayout } from "../worlds/contract/index.ts";
import { teamFields } from "@noopolis/model";
import { landmarkKind } from "../core/index.js";

export function installedCityFacilities(project, city) {
  const park = !!project.outdoorPlaces?.some(place => place.kind === "park");
  const candidate = city && project.teams.some(team => landmarkKind(project, team) === "school");
  const places = candidate || city ? [...cityLayout(project).places.values()] : [];
  const school = !!candidate && places.some(place => place.kind === "school");
  const venue = use => !!city && places.some(place => place.use === use);
  return { school, park, mall: venue("mall"), restaurant: venue("restaurant") };
}

export function requestedCityFacilities(choices, info) {
  if (choices === undefined) return {};
  if (!choices || Array.isArray(choices) || typeof choices !== "object" || Object.entries(choices)
    .some(([key, selected]) => !FACILITIES.includes(key) || typeof selected !== "boolean"))
    throw Error("Choose a school, park, mall or restaurant for this city.");
  const missing = Object.fromEntries(Object.entries(choices).filter(([key, selected]) => selected && !info.facilities[key]));
  if (Object.keys(missing).length && !info.supportsHouses) throw Error("Schools, parks, malls and restaurants belong to a society with a city view.");
  return missing;
}

export const FACILITIES = ["school", "park", "mall", "restaurant"];
// Visitor venues for the leisure plugs. Each has a reason to exist: shopping and strolls, or meals.
const venues = {
  mall: { use: "mall", name: (where, roman) => where ? where + (roman ? " Market Hall" : " Arcade") : roman ? "Forum Market Hall" : "City Arcade" },
  restaurant: { use: "restaurant", name: (where, roman) => where ? where + (roman ? " Taberna" : " Kitchen") : roman ? "Forum Taberna" : "Corner Kitchen" },
};

export function installCityFacilities(project, requested, named) {
  if (!FACILITIES.some(key => requested[key])) return {};
  // Match the neighborhood that has the most homes. A simple city can use
  // its root; a province-based world puts the site inside an actual town.
  const layout = cityLayout(project), districts = [...layout.districts.values()];
  const size = d => d.places.filter(place => place.kind === "house").length;
  const location = districts.reduce((first, next) => !first || size(next) > size(first) ? next : first, undefined);
  const parent = project.teams.find(team => team.id === location?.id);
  const roman = layout.architecture === "roman";
  const installed = {};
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
  for (const [key, venue] of Object.entries(venues)) if (requested[key]) {
    const base = venue.name(parent?.name, roman);
    const { id, name } = named(key, n => n === 1 ? base : base + " " + n);
    project.teams.push({ ...teamFields(id, name, parent?.id || null, "coral"), groupType: "Organization", mapSymbol: "office",
      buildingUse: venue.use, ...(parent && { cityDistrict: parent.id }) });
    installed[key] = id;
  }
  return installed;
}

import { cityLayout } from "./city-layout.js";
import { teamFields } from "./model.js";
import { landmarkKind } from "./orbit-scope.js";

export function installedCityFacilities(project, city) {
  const park = !!project.outdoorPlaces?.some(place => place.kind === "park");
  const candidate = city && project.teams.some(team => landmarkKind(project, team) === "school");
  const school = !!candidate && [...cityLayout(project).places.values()].some(place => place.kind === "school");
  return { school, park };
}

export function requestedCityFacilities(choices, info) {
  if (choices === undefined) return {};
  if (!choices || Array.isArray(choices) || typeof choices !== "object" || Object.entries(choices)
    .some(([key, selected]) => !["school", "park"].includes(key) || typeof selected !== "boolean"))
    throw Error("Choose a school or park for this city.");
  const missing = Object.fromEntries(Object.entries(choices).filter(([key, selected]) => selected && !info.facilities[key]));
  if (Object.keys(missing).length && !info.supportsHouses) throw Error("Schools and parks belong to a society with a city view.");
  return missing;
}

export function installCityFacilities(project, requested, named) {
  if (!requested.school && !requested.park) return {};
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
  return installed;
}

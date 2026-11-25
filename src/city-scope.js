import { civicStyles } from "./city-architecture.js";
import { placeBounds } from "./city-cutaway.js";
import { count } from "./elements.js";
import { drawIcons, esc, icon } from "./visuals.js";

const noun = { house: "home", school: "school", office: "workplace" };

export function cityScope(city, project, id) {
  const place = city.places.get(id) || (id === project.id ? city.places.get(project.rootGroupId) : null);
  const district = city.districts.get(place?.district || id);
  const currentDistrict = district?.id === project.id ? null : district;
  return {
    id: place?.id || currentDistrict?.id || project.id,
    place, currentDistrict, whole: !place && !currentDistrict,
    bounds: place ? placeBounds(place) : currentDistrict?.bounds || city.bounds,
    sectionPlaces: currentDistrict?.places || [...city.places.values()],
  };
}

function description({ place, sectionPlaces }) {
  if (place) {
    const house = place.kind === "house";
    return [
      count(place.members.length, house ? "resident" : "agent"),
      house ? count(place.plan.bedrooms, "bedroom") : count(place.members.length, "desk"),
      count(place.plan.floors.length, "floor"),
    ].join(" · ");
  }
  const homes = sectionPlaces.filter(p => p.kind === "house");
  const population = new Set((homes.length ? homes : sectionPlaces).flatMap(p => p.members.map(a => a.id)));
  const counts = new Map(Object.values(noun).map(name => [name, 0]));
  for (const p of sectionPlaces) {
    const type = civicStyles[p.use]?.noun || noun[p.kind];
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return [
    ...[...counts].filter(([, n]) => n).map(([name, n]) => count(n, name)),
    count(population.size, homes.length ? "resident" : "agent"),
  ].join(" · ");
}

export function showCityScope(space, s, scope, standalone, toolbar) {
  const { place, currentDistrict, whole } = scope;
  const pane = space.parentElement;
  const heading = pane.closest(".map-panel").querySelector(".canvas-heading");
  const crumb = pane.querySelector(".orbit-path");
  const to = (id, name) => '<button type="button" data-city-go="' + esc(id) + '">' + esc(name) + "</button>";
  pane.dataset.cityScope = scope.id;
  space.setAttribute("aria-label", place ? place.name + " floor plan" : (currentDistrict?.name || s.name) + " city map. Choose a building to look inside.");
  heading.textContent = place?.name || currentDistrict?.name || s.name;
  heading.closest("header").querySelector("p").textContent = description(scope);
  crumb.hidden = whole || !!standalone;
  crumb.innerHTML = [
    to(s.id, s.name),
    ...(currentDistrict ? [to(currentDistrict.id, currentDistrict.name)] : []),
    ...(place ? ['<span aria-current="page">' + esc(place.name) + "</span>"] : []),
  ].join(icon("right"));
  if (!place && currentDistrict) crumb.lastElementChild?.setAttribute("aria-current", "page");
  toolbar.querySelector("[data-city-plan]").lastChild.textContent = place ? "Floor plan" : "Street plan";
  const locator = toolbar.querySelector("select");
  if (locator) locator.value = whole ? "" : scope.id;
  drawIcons(crumb);
}

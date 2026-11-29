import { cityLayout } from "./city-layout.js";
import { transportCity } from "./public-transport.js";
import { isHousehold } from "./scene-kind.js";
import { pruneWorldActivities } from "./world-activities-records.js";
import { sameFields } from "./world-population-records.js";
import { familyDinners, leisureVenues, lunchWithColleagues, mallAfternoons } from "./world-leisure.js";

// Each activity is an optional plug on top of the plain daily routine. A plug
// whose place is missing does nothing, so the routine itself is the fallback:
// with no school, children spend the day at home; with no park, lunch stays at work;
// with no restaurant, meals stay at home or work; with no mall, afternoons stay at home.
export const WORLD_ACTIVITIES = ["schoolEscorts", "parkBreaks", "homeLessons", "restaurantMeals", "mallVisits"];
const privateVehicles = new Set(["Car", "Bicycle", "Horse", "Cart", "Boat"]);
const minute = clock => { const [h, m] = clock.split(":").map(Number); return h * 60 + m; };
const clock = total => String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
const walk = (id, from, to, departure, party) =>
  ({ id, from, to, departure, minutes: 10, mode: "Walk", channels: [], ...(party && { party }) });
// Only the shape the routine generator writes is eligible, so hand-written trips stay untouched.
const routine = person => person.trips?.length >= 2 && person.trips[0].id === "out" && person.trips.at(-1).id === "back";

export function readWorldActivities(project) {
  const saved = project.worldActivities?.version === 1 ? project.worldActivities.settings || {} : {};
  return { supported: !!transportCity(project), ...Object.fromEntries(WORLD_ACTIVITIES.map(key => [key, saved[key] === true])) };
}

function places(project) {
  const sites = [...cityLayout(project).places.values()];
  const schools = new Set(sites.filter(site => site.kind === "school").map(site => site.id));
  const parks = (project.outdoorPlaces || []).filter(place => place.kind === "park");
  // Trips name a place by its id or its display name.
  const district = new Map(sites.flatMap(site => [[site.id, site.district], [site.name, site.district]]));
  return { schools, parks, district, venues: leisureVenues(sites) };
}

function households(project) {
  const homes = new Map(project.teams.filter(isHousehold).map(home => [home.id, { home, adults: [], children: [] }]));
  for (const person of project.people) {
    const entry = homes.get(person.teamIds[0]);
    if (entry && routine(person) && person.trips[0].from === entry.home.id)
      entry[person.householdRole === "child" ? "children" : "adults"].push(person);
  }
  return [...homes.values()];
}

// Everyone who lives in each household, in design order, whatever their trips.
function residents(project) {
  const homes = new Map(project.teams.filter(isHousehold).map(home => [home.id, { home, members: [] }]));
  for (const person of project.people) homes.get(person.teamIds[0])?.members.push(person);
  return [...homes.values()].filter(entry => entry.members.length);
}

// A walking or transit commuter walks the children over; a driver drops them off
// on the way to work, so the party shares one vehicle.
function escortToSchool({ home, adults, children }, { schools }) {
  const pupils = children.filter(child => schools.has(child.trips[0].to));
  if (!pupils.length) return;
  const school = pupils[0].trips[0].to, depart = pupils[0].trips[0].departure, party = home.id + "-school";
  const adult = adults.find(a => a.trips[0].to !== school && a.trips[0].mode !== "Bicycle");
  if (!adult) return;
  const shift = adult.trips[0], mode = privateVehicles.has(shift.mode) ? shift.mode : "Walk";
  const run = id => ({ ...walk(id, home.id, school, depart, party), mode, ...(mode !== "Walk" && { minutes: 5 }) });
  // A child dropped off without their own bicycle walks home in the afternoon.
  for (const child of pupils.filter(c => c.trips[0].to === school)) {
    child.trips[0] = run("out");
    if (child.trips.at(-1).mode === "Bicycle") child.trips.splice(-1, 1, { ...child.trips.at(-1), mode: "Walk" });
  }
  adult.trips.splice(0, 1, run("school-run"),
    { ...shift, id: "school-to-work", from: school, departure: clock(minute(depart) + 15) });
}

// A child with no school trip stays home; one adult teaches them until noon.
function teachAtHome({ adults, children }, { schools }) {
  if (!children.length || children.some(child => schools.has(child.trips[0].to))) return;
  const adult = adults.find(a => minute(a.trips[0].departure) < 720);
  if (adult) adult.trips[0] = { ...adult.trips[0], departure: "12:30" };
}

function parkBreak(person, index, { parks, district }) {
  const work = person.trips[0].to;
  if (index % 2 || person.householdRole === "child" || person.trips.length !== 2 || !parks.length) return;
  const park = parks.find(p => p.district === district.get(work)) || parks[0];
  const out = 720 + (index % 3) * 10;
  person.trips.splice(1, 0, walk("park-break", work, park.id, clock(out)), walk("back-from-park", park.id, work, clock(out + 35)));
}

// Plugs only rewrite unedited routine trips. Turning one off restores the trips it
// replaced unless the author has since edited them.
export function applyWorldActivities(project, choices = {}, { newRoutineIds = [] } = {}) {
  const pruned = pruneWorldActivities(project);
  const current = readWorldActivities(pruned);
  const settings = Object.fromEntries(WORLD_ACTIVITIES.map(key => [key, choices[key] ?? current[key]]));
  const enabled = WORLD_ACTIVITIES.some(key => settings[key]);
  if (!WORLD_ACTIVITIES.some(key => settings[key] !== current[key]) && !(enabled && newRoutineIds.length)) return pruned;
  const next = structuredClone(pruned);
  const people = new Map(next.people.map(person => [person.id, person]));
  for (const [id, record] of Object.entries(next.worldActivities?.agents || {})) {
    const person = people.get(id);
    if (sameFields(person.trips, record.after)) person.trips = structuredClone(record.before);
  }
  const before = new Map(next.people.map(person => [person.id, structuredClone(person.trips)]));
  const sites = places(next);
  for (const household of households(next)) {
    if (settings.schoolEscorts) escortToSchool(household, sites);
    if (settings.homeLessons) teachAtHome(household, sites);
  }
  if (settings.parkBreaks) next.people.filter(routine).forEach((person, i) => parkBreak(person, i, sites));
  if (settings.restaurantMeals) lunchWithColleagues(next.people.filter(routine), sites.venues, sites.district);
  const homes = residents(next);
  if (settings.mallVisits) mallAfternoons(homes, sites.venues);
  if (settings.restaurantMeals) familyDinners(homes, sites.venues, sites.district);
  const agents = {};
  for (const person of next.people) if (!sameFields(person.trips, before.get(person.id)))
    agents[person.id] = { before: before.get(person.id), after: structuredClone(person.trips) };
  if (enabled || Object.keys(agents).length) next.worldActivities = { version: 1, settings, agents };
  else delete next.worldActivities;
  return sameFields(next, pruned) ? pruned : next;
}

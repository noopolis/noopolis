import { cityLayout } from "../../worlds/contract/index.ts";
import { transportCity, isHousehold, minuteOf, type Person, type Society, type Team, type Trip } from "@noopolis/model";
import { pruneWorldActivities, readActivityRecords } from "./world-activities-records.ts";
import { sameFields } from "./world-population-records.ts";
import {
  cafeVisits, cinemaEvenings, clinicCheckups, familyDinners, groceryErrands, gymWorkouts,
  leisureVenues, lunchWithColleagues, mallAfternoons, neighborVisits, type LeisureVenues, type Residents,
} from "./world-leisure.ts";
import { applyOrgFlows } from "./org-flows.ts";
import { clock, isRecord } from "./world-types.ts";

// Each activity is an optional plug on top of the plain daily routine. A plug
// whose place is missing does nothing, so the routine itself is the fallback:
// with no school, children spend the day at home; with no park, lunch stays at work;
// with no restaurant, meals stay at home or work; with no mall, afternoons stay at home.
export const WORLD_ACTIVITIES = [
  "schoolEscorts", "parkBreaks", "homeLessons", "restaurantMeals", "mallVisits",
  "cafeVisits", "cinemaEvenings", "gymWorkouts", "clinicCheckups", "groceryErrands",
  "orgVisits",
] as const;
export type WorldActivity = (typeof WORLD_ACTIVITIES)[number];
export type ActivityChoices = Partial<Record<WorldActivity, boolean>>;
export type ActivitySettings = Record<WorldActivity, boolean> & { supported: boolean };

const privateVehicles = new Set(["Car", "Bicycle", "Horse", "Cart", "Boat"]);
const walk = (id: string, from: string, to: string, departure: string, party?: string): Trip =>
  ({ id, from, to, departure, minutes: 10, mode: "Walk", channels: [], ...(party && { party }) });

// A person whose trips are the shape the routine generator writes: out first, back last.
interface RoutinePerson extends Person { trips: [Trip, ...Trip[]] }
// Only the shape the routine generator writes is eligible, so hand-written trips stay untouched.
const routine = (person: Person): person is RoutinePerson => (person.trips?.length ?? 0) >= 2 &&
  person.trips?.[0]?.id === "out" && person.trips.at(-1)?.id === "back";

// One value per activity, in WORLD_ACTIVITIES order.
const activityRecord = (value: (key: WorldActivity) => boolean): Record<WorldActivity, boolean> => ({
  schoolEscorts: value("schoolEscorts"), parkBreaks: value("parkBreaks"), homeLessons: value("homeLessons"),
  restaurantMeals: value("restaurantMeals"), mallVisits: value("mallVisits"),
  cafeVisits: value("cafeVisits"), cinemaEvenings: value("cinemaEvenings"), gymWorkouts: value("gymWorkouts"),
  clinicCheckups: value("clinicCheckups"), groceryErrands: value("groceryErrands"),
  orgVisits: value("orgVisits"),
});

export function readWorldActivities(project: Society): ActivitySettings {
  const saved = readActivityRecords(project)?.settings ?? {};
  return { supported: transportCity(project), ...activityRecord(key => saved[key] === true) };
}

interface Places { schools: Set<string>; parks: { id: string; district: string }[]; district: Map<string, string>; venues: LeisureVenues }

function places(project: Society): Places {
  const sites = [...cityLayout(project).places.values()];
  const schools = new Set(sites.filter(site => site.kind === "school").map(site => site.id));
  const parks = (project.outdoorPlaces || []).filter(place => place.kind === "park");
  // Trips name a place by its id or its display name.
  const district = new Map(sites.flatMap((site): [string, string][] => [[site.id, site.district], [site.name, site.district]]));
  return { schools, parks, district, venues: leisureVenues(sites) };
}

interface Household { home: Team; adults: RoutinePerson[]; children: RoutinePerson[] }

function households(project: Society): Household[] {
  const homes = new Map(project.teams.filter(isHousehold).map((home): [string, Household] => [home.id, { home, adults: [], children: [] }]));
  for (const person of project.people) {
    const entry = homes.get(person.teamIds[0] ?? "");
    if (entry && routine(person) && person.trips[0].from === entry.home.id)
      entry[person.householdRole === "child" ? "children" : "adults"].push(person);
  }
  return [...homes.values()];
}

// Everyone who lives in each household, in design order, whatever their trips.
function residents(project: Society): Residents[] {
  const homes = new Map(project.teams.filter(isHousehold).map((home): [string, Residents] => [home.id, { home, members: [] }]));
  for (const person of project.people) homes.get(person.teamIds[0] ?? "")?.members.push(person);
  return [...homes.values()].filter(entry => entry.members.length);
}

// A walking or transit commuter walks the children over; a driver drops them off
// on the way to work, so the party shares one vehicle.
function escortToSchool({ home, adults, children }: Household, { schools }: Places): void {
  const pupils = children.filter(child => schools.has(child.trips[0].to));
  const first = pupils[0];
  if (!first) return;
  const school = first.trips[0].to, depart = first.trips[0].departure, party = home.id + "-school";
  const adult = adults.find(a => a.trips[0].to !== school && a.trips[0].mode !== "Bicycle");
  if (!adult) return;
  const shift = adult.trips[0], mode = privateVehicles.has(shift.mode) ? shift.mode : "Walk";
  const run = (id: string): Trip => ({ ...walk(id, home.id, school, depart, party), mode, ...(mode !== "Walk" && { minutes: 5 }) });
  // A child dropped off without their own bicycle walks home in the afternoon.
  for (const child of pupils.filter(c => c.trips[0].to === school)) {
    child.trips[0] = run("out");
    const last = child.trips.at(-1);
    if (last?.mode === "Bicycle") child.trips.splice(-1, 1, { ...last, mode: "Walk" });
  }
  adult.trips.splice(0, 1, run("school-run"),
    { ...shift, id: "school-to-work", from: school, departure: clock(minuteOf(depart) + 15) });
}

// A child with no school trip stays home; one adult teaches them until noon.
function teachAtHome({ adults, children }: Household, { schools }: Places): void {
  if (!children.length || children.some(child => schools.has(child.trips[0].to))) return;
  const adult = adults.find(a => minuteOf(a.trips[0].departure) < 720);
  if (adult) adult.trips[0] = { ...adult.trips[0], departure: "12:30" };
}

function parkBreak(person: RoutinePerson, index: number, { parks, district }: Places): void {
  const work = person.trips[0].to;
  if (index % 2 || person.householdRole === "child" || person.trips.length !== 2) return;
  const park = parks.find(p => p.district === district.get(work)) || parks[0];
  if (!park) return;
  const out = 720 + (index % 3) * 10;
  person.trips.splice(1, 0, walk("park-break", work, park.id, clock(out)), walk("back-from-park", park.id, work, clock(out + 35)));
}

const tripList = (value: unknown): Trip[] | undefined => Array.isArray(value) ? value : undefined;

// Plugs only rewrite unedited routine trips. Turning one off restores the trips it
// replaced unless the author has since edited them.
export function applyWorldActivities(project: Society, choices: ActivityChoices = {},
  { newRoutineIds = [] }: { newRoutineIds?: string[] } = {}): Society {
  const pruned = pruneWorldActivities(project);
  const current = readWorldActivities(pruned);
  const settings = activityRecord(key => choices[key] ?? current[key]);
  const enabled = WORLD_ACTIVITIES.some(key => settings[key]);
  if (!WORLD_ACTIVITIES.some(key => settings[key] !== current[key]) && !(enabled && newRoutineIds.length)) return pruned;
  const next = structuredClone(pruned);
  const people = new Map(next.people.map(person => [person.id, person]));
  for (const [id, record] of Object.entries(readActivityRecords(next)?.agents || {})) {
    const person = people.get(id);
    if (person && isRecord(record) && sameFields(person.trips, record.after)) {
      const before = tripList(structuredClone(record.before));
      if (before) person.trips = before;
      else delete person.trips;
    }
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
  if (settings.clinicCheckups) clinicCheckups(homes, sites.venues, sites.district);
  if (settings.mallVisits) mallAfternoons(homes, sites.venues);
  if (settings.cafeVisits) cafeVisits(homes, sites.venues, sites.district);
  if (settings.groceryErrands) groceryErrands(homes, sites.venues, sites.district);
  if (settings.gymWorkouts) gymWorkouts(homes, sites.venues, sites.district);
  if (settings.restaurantMeals) familyDinners(homes, sites.venues, sites.district);
  if (settings.cinemaEvenings) cinemaEvenings(homes, sites.venues, sites.district);
  if (settings.restaurantMeals || settings.mallVisits) neighborVisits(homes, next.relations, sites.district);
  if (settings.orgVisits) applyOrgFlows(next);
  const agents: Record<string, { before: Trip[] | undefined; after: Trip[] | undefined }> = {};
  for (const person of next.people) if (!sameFields(person.trips, before.get(person.id)))
    agents[person.id] = { before: before.get(person.id), after: structuredClone(person.trips) };
  if (enabled || Object.keys(agents).length) next.worldActivities = { version: 1, settings, agents };
  else delete next.worldActivities;
  return sameFields(next, pruned) ? pruned : next;
}

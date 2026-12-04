import { teamFields } from "@noopolis/model";
import type { Person, Society, Team, Trip } from "@noopolis/model";
import { addCanalRoutines } from "./canal-routines.ts";
import { addCivicCenter, addWardCouncil } from "./canal-civic.ts";
import { applyWorldActivities } from "../world/index.ts";

// id, name, street, workplace and its two daytime roles.
type Neighborhood = [id: string, name: string, street: string, workplace: string, role: string, otherRole: string];
type Venue = [id: string, name: string, district: string, use: string, role: string, description: string];

// The item at index; the tables below are sized so every lookup lands.
function pick<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw Error("Canal Ward has no entry " + index + ".");
  return item;
}

const neighborhoods: Neighborhood[] = [
  ["lockside", "Lockside", "Lock Street", "The Canal Ledger", "Community reporter", "Copy editor"],
  ["reedbank", "Reedbank", "Mill Lane", "Reedbank Market", "Market vendor", "Stock coordinator"],
  ["switchyard", "Switchyard", "Tram Street", "Loop Transit", "Route planner", "Tram dispatcher"],
  ["lantern", "Lantern Hill", "Beacon Lane", "Lantern Library", "Librarian", "Archivist"],
  ["foundry", "Foundry Bend", "Kiln Street", "The Repair Works", "Repair technician", "Workshop steward"],
];
const families = (
  "Alder Amber Anvil Arbor Ash Aster Beacon Birch Brass Briar " +
  "Brook Cable Cedar Chalk Cinder Clay Cobalt Copper Coral Crane " +
  "Dowel Elm Ember Fern Flint Forge Garnet Glass Hazel Hemlock " +
  "Iris Jasper Juniper Kestrel Larch Linden Loom Maple Mica Moss " +
  "Oak Olive Opal Pine Quartz Reed Rivet Slate Spruce Willow"
).split(" ");
const calls = "Relay Luma Kite Spindle Dimple Flux Orbit Echo Pixel Coil Patch Wisp Loom Comet Spool Pica".split(" ");
const interests: [trait: string, hobby: string, goal: string][] = [
  ["Patient", "repairing clocks", "organize a repair afternoon"],
  ["Curious", "mapping footpaths", "find a quieter route across the ward"],
  ["Inventive", "building lanterns", "finish a lantern for the evening market"],
  ["Observant", "keeping a weather diary", "compare this week’s rain with a neighbor’s notes"],
  ["Sociable", "collecting local stories", "record a memory for the neighborhood archive"],
  ["Practical", "growing window-box herbs", "trade a cutting with another household"],
  ["Methodical", "cataloguing maps", "trace the old tram route"],
];
const patterns: [string, string][] = [
  ["AY", "AA"], ["AAY", "AYE"], ["AAYY", "AAEY"], ["AAYYE", "AAAYY"], ["AAYYEA", "AAYYYE"],
];
// Each neighborhood has its own place to eat; the mall sits in the most central one.
const restaurants: Record<string, string> = {
  lockside: "The Lock Kitchen", reedbank: "Reedbank Noodle Bar", switchyard: "Switchyard Diner",
  lantern: "Lantern Hill Bistro", foundry: "Foundry Grill",
};
const travel: [mode: string, minutes: number, channel: string][] = [
  ["Walk", 12, "Noticeboard"], ["Bicycle", 18, "Market posters"],
  ["Bus", 28, "Bus-stop bulletin"], ["Train", 37, "Station display"],
];
const networkId = "ward-wire";
const stagesFor = (index: number): string =>
  pick(pick(patterns, index % patterns.length), Math.floor(index / patterns.length) % 2);

export function wardPopulation(households: number): number {
  if (!Number.isSafeInteger(households) || households < 1 || households > families.length)
    throw Error("Choose between 1 and 50 households for Canal Ward.");
  return families.slice(0, households).reduce((total, _, i) => total + stagesFor(i).length, 0);
}

function group(
  id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string,
): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Ward wire", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18883 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

function trip(
  id: string, from: string, to: string, departure: string, mode: string, minutes: number, channel: string,
): Trip {
  return { id, from, to, departure, mode, minutes, channels: [channel] };
}

export function canalWard(householdCount = 50, civic = false, government = false): Society {
  const population = wardPopulation(householdCount);
  const s: Society = {
    id: householdCount === 50 ? "canal-ward" : "canal-ward-" + householdCount,
    name: householdCount === 50 ? "Canal Ward" : `Canal Ward (${householdCount} ${householdCount === 1 ? "household" : "households"})`,
    projectType: "society", description: "",
    liveSession: { publicTransport: { buses: {}, rail: { mode: "train" } } },
    teams: [], people: [], relations: [],
    prompt: "# Canal Ward\n\nA fictional canal town. Residents belong to a household and a daytime organization. Use the private local rooms for those memberships. When sharing a story, distinguish firsthand observations from what someone told you.\n",
  };
  const districtCount = Math.ceil(householdCount / 10), sites = new Map<string, Team>(), homes: Person[][] = [];
  for (const [id, name] of neighborhoods.slice(0, districtCount))
    s.teams.push(group(id, name, null, "blue", "Circle", "A neighborhood of Canal Ward.", "Families share the streets and places of this district."));
  s.teams.push(group("civic-life", "Schools and workplaces", null, "coral", "Circle",
    "The schools and workplaces serving Canal Ward.", "Residents meet people from other households here."));
  function siteFor(index: number, school: boolean): Team {
    const [district, name, , workplace] = pick(neighborhoods, index);
    const id = district + (school ? "-school" : "-works");
    let site = sites.get(id);
    if (!site) {
      site = group(id, school ? name + " School" : workplace, "civic-life", school ? "green" : "coral", "Organization",
        school ? "A neighborhood school for resident agents." : "A local workplace in " + name + ".",
        school ? "Students and staff share questions and plan school activities." : "Colleagues share observations and coordinate the day’s work.");
      site.mapSymbol = school ? "school" : "office";
      site.cityDistrict = district;
      if (!school) site.buildingUse = pick(["press", "market", "depot", "library", "workshop"], index);
      sites.set(id, site);
      s.teams.push(site);
    }
    return site;
  }
  function tie(from: Person, to: Person, type: string, note: string): void {
    s.relations.push({ id: "tie-" + from.id + "-" + to.id, from: from.id, to: to.id, type, note });
  }
  for (let h = 0; h < householdCount; h++) {
    const homeIndex = Math.floor(h / 10), [district, area, street] = pick(neighborhoods, homeIndex);
    const surname = pick(families, h), stages = stagesFor(h);
    const home = group("home-" + surname.toLowerCase(), surname + " household", district, "gold", "Household",
      "A family of " + stages.length + " on " + street + ".", "Family members compare their plans and decide together what to pass on.");
    const address = (8 + h % 10 * 3) + " " + street, members: Person[] = [];
    s.teams.push(home);
    for (const [slot, stage] of [...stages].entries()) {
      const serial = s.people.length + 1;
      const name = pick(calls, (h * 3 + slot * 7) % calls.length) + "-" + String(serial).padStart(3, "0");
      const id = name.toLowerCase();
      const student = stage === "Y", elder = stage === "E", school = student || (!elder && (h + slot) % 7 === 3);
      const dest = student ? homeIndex : (homeIndex + h % 3 + slot) % districtCount;
      const site = siteFor(dest, school);
      const role = student ? "Student" : school ? "Teacher" : elder ? "Community volunteer" : pick(pick(neighborhoods, dest), 4 + (h + slot) % 2);
      const [trait, hobby, goal] = pick(interests, (serial + h) % interests.length);
      const [mode, minutes, channel] = pick(travel, (h + slot) % travel.length);
      const departure = student ? "08:00" : elder ? "10:00" : "07:30";
      const homeward = student ? "15:15" : elder ? "13:00" : "18:00";
      const person: Person = {
        id, name, role, householdRole: student ? "child" : "adult", teamIds: [home.id, site.id], tools: [], traits: [trait],
        story: name + " lives with the " + surname + " family at " + address + " in " + area + ". A favorite pastime is " + hobby + ".",
        goal: "This week, " + goal + ".",
        instructions: "Use your household room for family matters and your " + site.name + " room for daytime matters. Check where a claim came from before repeating it.",
        trips: [trip("out", address, site.name, departure, mode, minutes, channel), trip("back", site.name, address, homeward, mode, minutes, channel)],
        runtime: { name: "picoclaw" },
      };
      if (serial === 1)
        person.seed = "# Desk note\n\nThe East Footbridge will close for repairs on Saturday morning. The notice arrived at the Ledger before the first edition. Confirm it with your colleagues before sharing it.\n";
      s.people.push(person);
      members.push(person);
      if (slot) {
        const type = student ? "Cares for" : elder ? "Is family of" : slot === 1 ? "Is partnered with" : "Is family of";
        tie(pick(members, 0), person, type, "Members of the " + surname + " household at " + address + ".");
      }
    }
    homes.push(members);
  }
  const half = Math.floor(homes.length / 2);
  for (let i = 0; i < half; i++) {
    const a = pick(pick(homes, i), 0), b = pick(pick(homes, i + half), 0);
    tie(a, b, "Is extended family of", "They visit each other and exchange family news across households.");
  }
  if (civic) addCivicCenter(s);
  if (civic && government) addWardCouncil(s);
  for (const district of s.teams.filter((t) => !t.parentId))
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  s.description = population + " residents in " + householdCount + (householdCount === 1 ? " family." : " families.") +
    " Follow family ties, commutes, schools and workplaces in a canal town.";
  return s;
}

// A retired volunteer from the same neighborhood works the lunch shift at each venue
// instead of crossing town to their old volunteer post. A venue opens
// only where a neighbor can staff it, so a small town may have none.
function openVenues(project: Society): void {
  const groups = new Map(project.teams.map(team => [team.id, team]));
  const taken = new Set<string>();
  const districts = project.teams.filter(team => !team.parentId && Object.hasOwn(restaurants, team.id));
  const center = districts.find(d => d.id === "switchyard") || districts[0];
  const venues = districts.map(({ id, name }): Venue => [id + "-restaurant", restaurants[id] ?? name, id, "restaurant", "Cook",
    "Where " + name + " eats out with colleagues, friends and family."]);
  if (center) venues.push(["canal-arcade", "Canal Arcade", center.id, "mall", "Shop assistant", "Shops and covered walks for afternoon strolls."]);
  for (const [id, name, district, use, role, description] of venues) {
    // Walkers and cyclists only: moving a rider off the trains or buses would reshuffle the
    // waiting places of everyone else on that platform.
    const volunteer = project.people.find(person => !taken.has(person.id) && person.role === "Community volunteer" &&
      groups.get(person.teamIds[0] ?? "")?.parentId === district && person.trips?.length === 2 &&
      person.trips.every(trip => trip.mode === "Walk" || trip.mode === "Bicycle"));
    const out = volunteer?.trips?.[0], back = volunteer?.trips?.[1];
    if (!volunteer || !out || !back) continue;
    taken.add(volunteer.id);
    project.teams.push({ ...group(id, name, "civic-life", "coral", "Organization", description, "Staff and guests meet over the day."),
      mapSymbol: "office", buildingUse: use, cityDistrict: district });
    volunteer.teamIds = [pick(volunteer.teamIds, 0), id];
    volunteer.role = role;
    volunteer.story = volunteer.story.replace(/\.$/, ". " + volunteer.name.split("-")[0] + " works the lunch shift at " + name + ".");
    volunteer.trips = [{ ...out, to: name }, { ...back, from: name }];
  }
}

export function canalMetropolis(households = 50, civic = false): Society {
  const base = canalWard(households, civic);
  const project: Society = {
    ...structuredClone(base),
    id: "canal-metropolis",
    name: "Canal Metropolis",
    description: "Follow " + base.people.length + " residents on school runs, bus journeys and park breaks in Canal Ward.",
    sceneRenderer: "metropolis",
    worldLayout: "metropolis",
    blueprint: "metropolis",
  };
  addCanalRoutines(project, base);
  openVenues(project);
  return applyWorldActivities(project, { restaurantMeals: true, mallVisits: true });
}

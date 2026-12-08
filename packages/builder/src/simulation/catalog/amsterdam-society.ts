// Amsterdam as a world-agnostic society: five real districts, their places, twenty households and the routines that
// carry residents across bridges and neighborhoods all day. The graph names districts, places and people, never
// coordinates: the Amsterdam world preset lays it out on the real map, and any other street world relocates it intact.
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Relation, Society, Team, Trip } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";
import { amsterdamDistricts, amsterdamPlace, amsterdamPlaces, type AmsterdamPlace } from "./amsterdam-places.ts";
import { amsterdamHouseholds, extendedFamilies, interests, type Household, type Resident } from "./amsterdam-residents.ts";

const networkId = "stad-wire";
const polityId = "gemeente-amsterdam";
const channels: Record<string, string> = {
  Walk: "Neighborhood noticeboard", Bicycle: "Bike-lane signs", Bus: "GVB stop display", Tram: "Tram stop board",
};
// Where colleagues step out for lunch, by the district of their workplace.
const lunchSpots: Record<string, string> = {
  "de-wallen": "dam-square", centrum: "kalverstraat-market", "negen-straatjes": "reestraat-bakery",
  jordaan: "noordermarkt", plantage: "hortus-botanicus",
};
// Evening outings for working adults, and afternoon outings for elders, taken in turn.
const evenings = ["cafe-t-mandje", "keizersgracht-filmhuis", "artis-hall", "oude-kerk"];
const afternoons = ["karthuizer-hofje", "hortus-botanicus", "plantage-clinic", "dam-square"];

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const slug = (text: string): string =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function placeGroup(place: AmsterdamPlace): Team {
  return { ...group(place.id, place.name, place.district, place.school ? "green" : "coral", "Organization", place.description,
    place.school ? "Pupils and teachers share questions and plan the school day." : "Colleagues share what they saw and coordinate the day's work."),
  // A school is drawn by its map symbol; every other place by its building use.
  mapSymbol: place.school ? "school" : "office", ...(!place.school && { buildingUse: place.use }), cityDistrict: place.district,
  affordances: structuredClone(place.affordances), ...(place.frontage && { frontage: structuredClone(place.frontage) }) };
}

function outdoorPlace(place: AmsterdamPlace): OutdoorPlace {
  return { id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) };
}

// Private local rooms: one per household and one per place in the district.
function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Stad wire", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18885 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: [channels[mode] ?? "Neighborhood noticeboard"], ...(party && { party }) });

// The default day of each life stage: [leave home, leave the day's place].
const defaultShift = (stage: Resident[1], index: number): [number, number] => {
  if (stage === "C") return [480 + (index % 3) * 5, 930 + (index % 2) * 10];
  if (stage === "S") return [525 + (index % 2) * 15, 1050];
  if (stage === "E") return [570 + (index % 3) * 10, 750 + (index % 2) * 15];
  return [450 + (index % 4) * 10, 1020 + (index % 3) * 15];
};
const travelMinutes = (mode: string, same: boolean): number => same ? 10 : mode === "Bicycle" ? 15 : mode === "Walk" ? 25 : 30;
// A trip to a place in the home district is a walk; farther, the resident cycles, or an elder or child takes the bus.
const sideMode = (stage: Resident[1], mode: string, same: boolean): string =>
  same ? "Walk" : mode !== "Walk" ? mode : stage === "E" || stage === "C" ? "Bus" : "Bicycle";

interface Day { person: Person; stage: Resident[1]; home: Household; place: string; mode: string; shift: [number, number] }

interface Outing { venue: string; minute: number; party?: string | undefined }

// Out to the day's place, an optional lunch break, home again, and an optional evening or afternoon outing.
function routine({ stage, home, place, mode, shift: [start, end] }: Day, index: number, outing: Outing | undefined): Trip[] {
  const same = (id: string) => amsterdamPlace(id).district === home.district;
  const trips = [trip("out", home.id, place, start, mode, travelMinutes(mode, same(place)))];
  const lunch = lunchSpots[amsterdamPlace(place).district];
  if (stage === "A" && lunch && index % 3 === 0 && start <= 720 && end >= 840)
    trips.push(trip("lunch", place, lunch, 750, "Walk", 10), trip("back-from-lunch", lunch, place, 795, "Walk", 10));
  trips.push(trip("back", place, home.id, end, mode, travelMinutes(mode, same(place))));
  if (stage === "E" && end <= 900 && index % 2 === 0) {
    const spot = afternoons[index % afternoons.length] ?? "dam-square", there = sideMode(stage, mode, same(spot));
    trips.push(trip("afternoon-out", home.id, spot, 870, there, travelMinutes(there, same(spot))),
      trip("afternoon-home", spot, home.id, 975, there, travelMinutes(there, same(spot))));
  }
  if (outing) {
    // Everyone in the party shares the mode, so a couple leaves and returns as one journey.
    const there = same(outing.venue) ? "Walk" : "Bicycle", minutes = travelMinutes(there, same(outing.venue));
    const homeward = outing.venue === "cafe-t-mandje" ? 1365 : 1335;
    trips.push(trip("evening-out", home.id, outing.venue, outing.minute, there, minutes, outing.party),
      trip("evening-home", outing.venue, home.id, homeward, there, minutes, outing.party));
  }
  return trips;
}

function resident(home: Household, [given, stage, role, place, mode, trait, shift]: Resident, index: number): Day {
  const name = given + " " + home.surname, area = amsterdamDistricts.find((d) => d.id === home.district)?.name ?? home.district;
  const [hobby, goal] = interests[trait] ?? ["walking along the canals", "meet a new neighbor"];
  const site = amsterdamPlace(place), child = stage === "C";
  const doing = child ? "goes to " + site.name : stage === "S" ? "studies at " + site.name : "works as " + role.toLowerCase() + " at " + site.name;
  const person: Person = {
    id: slug(name), name, role, householdRole: child ? "child" : "adult", teamIds: [home.id, place], tools: [],
    traits: mode === "Bicycle" ? [trait, "Bike lover"] : mode === "Tram" || mode === "Bus" ? [trait, "Transit commuter"] : [trait, "Never drives"],
    story: name + " lives with the " + home.surname + " household at " + home.address + " in " + area + " and " + doing +
      ". A favorite pastime is " + hobby + ".",
    goal: "This week, " + goal + ".",
    instructions: "Use your household room for family matters and your " + site.name +
      " room for daytime matters. Say whether you saw something yourself or heard it from someone before repeating it.",
    runtime: { name: "picoclaw" },
  };
  const hours: [number, number] = shift ? [minuteOf(shift[0]), minuteOf(shift[1])] : defaultShift(stage, index);
  return { person, stage, home, place, mode, shift: hours };
}

function householdTies(days: Day[], surname: string, address: string): Relation[] {
  const note = "Members of the " + surname + " household at " + address + ".";
  const adults = days.filter((d) => d.stage === "A"), elders = days.filter((d) => d.stage === "E");
  const head = adults[0] ?? elders[0];
  if (!head) return [];
  const ties: Relation[] = [];
  const tie = (from: Day, to: Day, type: string) =>
    ties.push({ id: "tie-" + from.person.id + "-" + to.person.id, from: from.person.id, to: to.person.id, type, note });
  const partner = adults[1] ?? (adults.length ? undefined : elders[1]);
  for (const day of days) {
    if (day === head) continue;
    const type = day === partner ? "Is partnered with" : day.stage === "C" ? "Cares for" : "Is family of";
    tie(head, day, type);
  }
  return ties;
}

/** Amsterdam: five districts, their places and twenty households, opened in the Amsterdam world preset. */
export function amsterdamSociety(): Society {
  const s: Society = {
    id: "amsterdam", name: "Amsterdam", projectType: "society", description: "",
    // A minute a second: the real map is kilometres across, and in real time nothing moves before seven.
    liveSession: { speed: 60, simSecondsPerTick: 15, publicTransport: { lines: cityTransitLineSpecs("amsterdam") } },
    // Weather drawn from the climate calibrated to KNMI's Schiphol normals.
    liveWeather: { mode: "climate", preset: "amsterdam" },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: polityId, name: "Gemeente Amsterdam" }],
    districts: amsterdamDistricts.map(({ id, name }) => ({ id, name, polityId })),
    prompt: "# Amsterdam\n\nFive districts of Amsterdam: De Wallen, Centrum & Dam, De Negen Straatjes, the Jordaan and the Plantage. " +
      "Residents belong to a household and a daytime place. Use the private local rooms for those memberships. " +
      "When sharing a story, distinguish firsthand observations from what someone told you.\n",
  };
  for (const d of amsterdamDistricts)
    s.teams.push(group(d.id, d.name, null, "blue", "Circle", d.description + " Homes along " + d.streets + ".",
      "Neighbors share the streets, bridges and places of this district."));
  for (const place of amsterdamPlaces) {
    if (place.outdoor) s.outdoorPlaces?.push(outdoorPlace(place));
    else s.teams.push(placeGroup(place));
  }
  const days: Day[] = [];
  for (const home of amsterdamHouseholds) {
    s.teams.push(group(home.id, home.surname.replace(/^./, (c) => c.toUpperCase()) + " household", home.district, "gold", "Household",
      "A family of " + home.members.length + " at " + home.address + ".", "Family members compare their plans and decide together what to pass on."));
    const members = home.members.map((member) => resident(home, member, days.length + home.members.indexOf(member)));
    s.relations.push(...householdTies(members, home.surname, home.address));
    days.push(...members);
  }
  // Every other household goes out in the evening: the working adults home by half past six, together.
  amsterdamHouseholds.forEach((home, h) => {
    const members = days.filter((d) => d.home === home);
    const going = h % 2 ? members.filter((d) => d.stage === "A" && d.shift[1] <= 1110) : [];
    const venue = evenings[Math.floor(h / 2) % evenings.length] ?? "cafe-t-mandje";
    const outing: Outing = { venue, minute: 1200 + (h % 3) * 10, ...(going.length > 1 && { party: home.id + "-evening" }) };
    for (const day of members)
      day.person.trips = routine(day, days.indexOf(day), going.includes(day) ? outing : undefined);
  });
  s.people = days.map((d) => d.person);
  // The Nieuwmarkt terraces need a member so the society compiles. The crowd on the pavement is separate.
  const bars = ["cafe-t-loosje", "cafe-de-zon", "villa-nieuwmarkt", "temple-bar"];
  s.people.filter((p) => p.householdRole === "adult" && !p.teamIds.some((id) => id.startsWith("raam-"))).slice(0, bars.length)
    .forEach((person, i) => { const bar = bars[i]; if (bar) person.teamIds.push(bar); });
  const heads = new Map(amsterdamHouseholds.map((home) => [home.id, days.find((d) => d.home === home)?.person.id]));
  for (const [a, b, note] of extendedFamilies) {
    const from = heads.get(a), to = heads.get(b);
    if (from && to) s.relations.push({ id: "family-" + from + "-" + to, from, to, type: "Is extended family of", note });
  }
  for (const place of amsterdamPlaces) {
    const staff = days.filter((d) => d.place === place.id && d.stage !== "C" && d.stage !== "S");
    staff.slice(1).forEach((d, i) => {
      const lead = staff[i];
      if (lead) s.relations.push({ id: "work-" + lead.person.id + "-" + d.person.id, from: lead.person.id, to: d.person.id,
        type: "Works with", note: "Colleagues at " + place.name + "." });
    });
  }
  for (const district of s.teams.filter((t) => !t.parentId))
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  s.description = s.people.length + " residents in " + amsterdamHouseholds.length + " households across De Wallen, Centrum, " +
    "De Negen Straatjes, the Jordaan and the Plantage. Follow commutes, school runs and evenings out across the canals.";
  applyBlueprint(s, s, "amsterdam");
  s.population = "population/amsterdam-centre";
  return s;
}

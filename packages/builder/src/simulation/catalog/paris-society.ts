// Paris as a world-agnostic society: five real districts, their places, twenty households and the routines that
// carry residents across Seine bridges and quartiers all day. The graph names districts, places and people, never
// coordinates: the Paris world preset lays it out on the real map, and any other street world relocates it intact.
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Relation, Society, Team, Trip } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";
import { parisDistricts, parisPlace, parisPlaces, type ParisPlace } from "./paris-places.ts";
import { extendedFamilies, interests, parisHouseholds, type Household, type Resident } from "./paris-residents.ts";

const networkId = "seine-wire";
const polityId = "ville-de-paris";
const channels: Record<string, string> = {
  Walk: "Neighborhood noticeboard", Bicycle: "Velib lane signs", Bus: "RATP stop display",
};
// Where colleagues step out for lunch, by the district of their workplace.
const lunchSpots: Record<string, string> = {
  "ile-de-la-cite": "square-vert-galant",
  "louvre-halles": "boulangerie-montorgueil",
  marais: "marche-enfants-rouges",
  "quartier-latin": "cafe-de-flore",
  "bastille-lyon": "brasserie-bastille",
  "champs-elysees-eiffel": "cafe-champs-elysees",
};
// Evening outings for working adults, and afternoon outings for elders, taken in turn.
const evenings = ["brasserie-bastille", "cafe-de-flore", "centre-pompidou", "tour-eiffel", "cafe-champs-elysees", "tour-eiffel"];
const afternoons = ["place-des-vosges", "jardin-palais-royal", "champ-de-mars", "arc-de-triomphe"];

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function placeGroup(place: ParisPlace): Team {
  return { ...group(place.id, place.name, place.district, place.school ? "green" : "coral", "Organization", place.description,
    place.school ? "Pupils and teachers share questions and plan the school day." : "Colleagues share what they saw and coordinate the day's work."),
  // A school is drawn by its map symbol; every other place by its building use.
  mapSymbol: place.school ? "school" : "office", ...(!place.school && { buildingUse: place.use }), cityDistrict: place.district,
  affordances: structuredClone(place.affordances) };
}

function outdoorPlace(place: ParisPlace): OutdoorPlace {
  return { id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) };
}

// Private local rooms: one per household and one per place in the district.
function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Seine wire", provider: "moltnet",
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
  const same = (id: string) => parisPlace(id).district === home.district;
  const trips = [trip("out", home.id, place, start, mode, travelMinutes(mode, same(place)))];
  const lunch = lunchSpots[parisPlace(place).district];
  if (stage === "A" && lunch && index % 3 === 0 && start <= 720 && end >= 840)
    trips.push(trip("lunch", place, lunch, 750, "Walk", 10), trip("back-from-lunch", lunch, place, 795, "Walk", 10));
  trips.push(trip("back", place, home.id, end, mode, travelMinutes(mode, same(place))));
  if (stage === "E" && end <= 900 && index % 2 === 0) {
    const spot = afternoons[index % afternoons.length] ?? "square-vert-galant", there = sideMode(stage, mode, same(spot));
    trips.push(trip("afternoon-out", home.id, spot, 870, there, travelMinutes(there, same(spot))),
      trip("afternoon-home", spot, home.id, 975, there, travelMinutes(there, same(spot))));
  }
  if (outing) {
    // Everyone in the party shares the mode, so a couple leaves and returns as one journey.
    const there = same(outing.venue) ? "Walk" : "Bicycle", minutes = travelMinutes(there, same(outing.venue));
    const homeward = outing.venue === "brasserie-bastille" || outing.venue === "cafe-de-flore" || outing.venue === "cafe-champs-elysees" ? 1365 : 1335;
    trips.push(trip("evening-out", home.id, outing.venue, outing.minute, there, minutes, outing.party),
      trip("evening-home", outing.venue, home.id, homeward, there, minutes, outing.party));
  }
  return trips;
}

function resident(home: Household, [given, stage, role, place, mode, trait, shift]: Resident, index: number): Day {
  const name = given + " " + home.surname, area = parisDistricts.find((d) => d.id === home.district)?.name ?? home.district;
  const [hobby, goal] = interests[trait] ?? ["walking along the Seine quays", "meet a new neighbor"];
  const site = parisPlace(place), child = stage === "C";
  const doing = child ? "goes to " + site.name : stage === "S" ? "studies at " + site.name : "works as " + role.toLowerCase() + " at " + site.name;
  const person: Person = {
    id: slug(name), name, role, householdRole: child ? "child" : "adult", teamIds: [home.id, place], tools: [],
    traits: mode === "Bicycle" ? [trait, "Bike lover"] : mode === "Bus" ? [trait, "Transit commuter"] : [trait, "Never drives"],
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

/** Paris: five districts, their places and twenty households, opened in the Paris world preset. */
export function parisSociety(): Society {
  const s: Society = {
    id: "paris", name: "Paris", projectType: "society", description: "",
    // A minute a second: central Paris runs real RATP Metro, RER and buses alongside Velib and walking.
    liveSession: { speed: 60, simSecondsPerTick: 15, publicTransport: { lines: cityTransitLineSpecs("paris") } },
    // Weather drawn from the climate calibrated to Meteo-France Paris-Montsouris normals.
    liveWeather: { mode: "climate", preset: "paris" },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: polityId, name: "Ville de Paris" }],
    districts: parisDistricts.map(({ id, name }) => ({ id, name, polityId })),
    prompt: "# Paris\n\nSix districts of Paris: Ile de la Cite, Louvre & Les Halles, Le Marais, " +
      "Quartier Latin & Saint-Germain, Bastille & Gare de Lyon and Champs-Elysees & Tour Eiffel. Residents belong to a household and a daytime place. " +
      "Use the private local rooms for those memberships. When sharing a story, distinguish firsthand observations from what someone told you.\n",
  };
  for (const d of parisDistricts)
    s.teams.push(group(d.id, d.name, null, "blue", "Circle", d.description + " Homes along " + d.streets + ".",
      "Neighbors share the streets, bridges and places of this district."));
  for (const place of parisPlaces) {
    if (place.outdoor) s.outdoorPlaces?.push(outdoorPlace(place));
    else s.teams.push(placeGroup(place));
  }
  const days: Day[] = [];
  for (const home of parisHouseholds) {
    s.teams.push(group(home.id, home.surname.replace(/^./, (c) => c.toUpperCase()) + " household", home.district, "gold", "Household",
      "A family of " + home.members.length + " at " + home.address + ".", "Family members compare their plans and decide together what to pass on."));
    const members = home.members.map((member) => resident(home, member, days.length + home.members.indexOf(member)));
    s.relations.push(...householdTies(members, home.surname, home.address));
    days.push(...members);
  }
  // Every other household goes out in the evening: the working adults home by half past six, together.
  parisHouseholds.forEach((home, h) => {
    const members = days.filter((d) => d.home === home);
    const going = h % 2 ? members.filter((d) => d.stage === "A" && d.shift[1] <= 1110) : [];
    const venue = evenings[Math.floor(h / 2) % evenings.length] ?? "brasserie-bastille";
    const outing: Outing = { venue, minute: 1200 + (h % 3) * 10, ...(going.length > 1 && { party: home.id + "-evening" }) };
    for (const day of members)
      day.person.trips = routine(day, days.indexOf(day), going.includes(day) ? outing : undefined);
  });
  s.people = days.map((d) => d.person);
  const heads = new Map(parisHouseholds.map((home) => [home.id, days.find((d) => d.home === home)?.person.id]));
  for (const [a, b, note] of extendedFamilies) {
    const from = heads.get(a), to = heads.get(b);
    if (from && to) s.relations.push({ id: "family-" + from + "-" + to, from, to, type: "Is extended family of", note });
  }
  for (const place of parisPlaces) {
    const staff = days.filter((d) => d.place === place.id && d.stage !== "C" && d.stage !== "S");
    staff.slice(1).forEach((d, i) => {
      const lead = staff[i];
      if (lead) s.relations.push({ id: "work-" + lead.person.id + "-" + d.person.id, from: lead.person.id, to: d.person.id,
        type: "Works with", note: "Colleagues at " + place.name + "." });
    });
  }
  for (const district of s.teams.filter((t) => !t.parentId))
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  s.description = s.people.length + " residents in " + parisHouseholds.length + " households across Ile de la Cite, " +
    "Louvre & Les Halles, Le Marais, the Quartier Latin, Bastille & Gare de Lyon and Champs-Elysees & Tour Eiffel. Follow commutes, school runs and evenings out across the Seine.";
  applyBlueprint(s, s, "paris");
  s.population = "population/paris-centre";
  return s;
}

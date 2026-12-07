// Midtown Manhattan, New York society: four real Midtown districts, 20 households (preserving the cast from the
// former Dense Metropolis Grid preset), real landmark workplaces (Empire State Building, Chrysler Building,
// 30 Rockefeller Plaza, The New York Times Building, Grand Central Terminal, Port Authority Bus Terminal),
// municipal governance and MTA subway/bus transit.
import {
  defaultCivicRoles, teamFields,
  type OutdoorPlace, type Person, type Relation, type Society, type Team, type Trip,
} from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";

interface DistrictSpec {
  id: string;
  name: string;
  color: string;
  school: { id: string; name: string };
  workplaces: readonly { id: string; name: string; use: string; role: string }[];
  park: { id: string; name: string };
}

const DISTRICTS: readonly DistrictSpec[] = [
  {
    id: "times-square",
    name: "Times Square & Eighth Avenue",
    color: "green",
    school: { id: "ps-51-elias-howe", name: "PS 51 Elias Howe" },
    workplaces: [
      { id: "nyt-building", name: "The New York Times Building", use: "press", role: "Newsroom printer" },
      { id: "midtown-west-clinic", name: "Midtown West Clinic", use: "clinic", role: "Nurse" },
      { id: "eighth-ave-deli", name: "Eighth Avenue Deli", use: "cafe", role: "Baker" },
      { id: "port-authority", name: "Port Authority Bus Terminal", use: "depot", role: "Bus dispatcher" },
    ],
    park: { id: "times-square-plaza", name: "Times Square" },
  },
  {
    id: "midtown-east",
    name: "Midtown East & Grand Central",
    color: "gold",
    school: { id: "ps-59-beekman", name: "PS 59 Beekman Hill" },
    workplaces: [
      { id: "grand-central-market", name: "Grand Central Market", use: "market", role: "Market vendor" },
      { id: "rockefeller-center", name: "30 Rockefeller Plaza", use: "office", role: "Designer" },
      { id: "chrysler-building", name: "Chrysler Building", use: "office", role: "Architect" },
    ],
    park: { id: "tudor-city-greens", name: "Tudor City Greens" },
  },
  {
    id: "garment-herald",
    name: "Herald Square & Bryant Park",
    color: "coral",
    school: { id: "fashion-industries-high", name: "Fashion Industries High School" },
    workplaces: [
      { id: "empire-state", name: "Empire State Building", use: "office", role: "Operations manager" },
      { id: "herald-pharmacy", name: "Herald Square Pharmacy", use: "clinic", role: "Pharmacist" },
      { id: "snfl-library", name: "Stavros Niarchos Foundation Library", use: "library", role: "Librarian" },
    ],
    park: { id: "bryant-park", name: "Bryant Park" },
  },
  {
    id: "murray-hill",
    name: "Murray Hill & Tudor City",
    color: "blue",
    school: { id: "ps-116-murray-hill", name: "PS 116 Mary Lindley Murray" },
    workplaces: [
      { id: "murray-hill-workshop", name: "Murray Hill Studio", use: "workshop", role: "Technician" },
      { id: "grand-central", name: "Grand Central Terminal", use: "depot", role: "Dispatcher" },
    ],
    park: { id: "herald-square", name: "Herald Square" },
  },
];

const FIRST_ADULTS: readonly string[] = [
  "Nora Lin", "Samir Patel", "Clara Silva", "David Okafor", "Hana Sato",
  "Jonas Berg", "Leila Haddad", "Mateo Cruz", "Priya Nair", "Oskar Holm",
  "Amina Diallo", "Lukas Novak", "Sofia Costa", "Tariq Mansour", "Elena Popescu",
  "Kenji Mori", "Marta Kowalska", "Yusuf Demir", "Hannah Meyer", "Diego Morales",
];

const SECOND_ADULTS: readonly string[] = [
  "Tomas Vega", "Maya Chen", "Arjun Rao", "Ingrid Solberg", "Rami Khoury",
  "Tessa Braun", "Kwesi Mensah", "Lucia Ortega", "Victor Petrov", "Nadia Benali",
  "Daniel Cho", "Freya Lind", "Omar Farouk", "Zoe Laurent", "Bruno Rossi",
  "Aisha Bello", "Filip Horak", "Carmen Ruiz", "Soren Dahl", "Mei Wu",
];

const CHILDREN: readonly string[] = [
  "Mina Lin", "Rohan Patel", "Leo Silva", "Zara Okafor", "Ren Sato",
  "Ella Berg", "Sami Haddad", "Maya Cruz", "Dev Nair", "Nils Holm",
  "Kofi Diallo", "Aneta Novak", "Hugo Costa", "Lina Mansour", "Radu Popescu",
  "Yuki Mori", "Jan Kowalski", "Ada Demir", "Emil Meyer", "Eva Morales",
];

const EXTRA_CHILDREN: readonly string[] = [
  "Kai Lin", "Tara Patel", "Noa Silva", "Bina Okafor", "Sora Sato",
];

const TRAVEL_MODES: readonly string[] = ["Walk", "Bus", "Subway", "Bus", "Walk", "Subway"];
const MODE_CHANNEL: Record<string, string> = {
  Walk: "Street signage",
  Bus: "MTA bus display",
  Subway: "MTA subway board",
};
const TRAITS: readonly string[] = ["Methodical", "Curious", "Patient", "Practical", "Sociable", "Observant"];
const DEPARTURES: readonly string[] = ["07:30", "07:45", "08:00", "08:15", "08:30"];
const SECOND_DEPARTURES: readonly string[] = ["07:38", "07:53", "08:08", "08:23", "08:38"];
const CHILD_DEPARTURES: readonly string[] = ["08:02", "08:06", "08:10", "08:14", "08:18"];
const RETURNS: readonly string[] = ["16:45", "17:00", "17:15", "17:30", "17:45"];
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function addMidtownCouncil(project: Society, districtSpec: DistrictSpec): void {
  const sites = [
    { id: "community-board-5", name: "Manhattan Community Board 5", use: "city-hall", role: "Board chair", civic: "mayor" as const },
    { id: "midtown-community-court", name: "Midtown Community Court", use: "courthouse", role: "Judge", civic: "judge" as const },
    { id: "midtown-south-precinct", name: "NYPD Midtown South Precinct", use: "police-station", role: "Police officer", civic: "police" as const },
    { id: "times-square-alliance", name: "Times Square Alliance", use: "plaza", role: "Public safety officer", civic: "civilian" as const },
  ];
  const adults = project.people.filter((p) => p.householdRole === "adult");
  const assigned: Record<string, string> = {};
  const district = project.teams.find((t) => t.id === districtSpec.id);
  for (const [i, site] of sites.entries()) {
    const person = adults[i]!;
    assigned[site.id] = person.id;
    project.teams.push({
      ...teamFields(site.id, site.name, districtSpec.id, "gold"),
      groupType: "Organization",
      description: site.name + " serving Midtown Manhattan.",
      dynamics: "Staff and residents meet during business hours.",
      mapSymbol: "office",
      buildingUse: site.use,
      cityDistrict: districtSpec.id,
    });
    const oldWork = person.teamIds[1];
    person.teamIds = [person.teamIds[0]!, site.id];
    person.role = site.role;
    if (oldWork) person.instructions = person.instructions?.replace(/^Work at .+? and return/, "Work at " + site.name + " and return");
    if (oldWork && person.trips) {
      person.trips = person.trips.map((trip) => ({
        ...trip,
        from: trip.from === oldWork ? site.id : trip.from,
        to: trip.to === oldWork ? site.id : trip.to,
      }));
    }
    const net = district?.networks?.[0];
    if (net?.rooms) net.rooms.push({ id: site.id, members: [site.id], visibility: "private", write_policy: "members" });
  }
  const mayor = assigned["community-board-5"]!;
  const officer = assigned["midtown-south-precinct"]!;
  const judge = assigned["midtown-community-court"]!;
  for (const person of project.people) {
    person.civicRole = person.id === mayor ? "mayor" : person.id === officer ? "police" : person.id === judge ? "judge" : "civilian";
  }
  const subject = project.people.find((p) => p.civicRole === "civilian")?.id;
  project.civics = {
    roles: structuredClone([...defaultCivicRoles]),
    government: { name: "Manhattan Community Board 5", seat: "community-board-5" },
    rulebook: {
      name: "Midtown street rules",
      rules: [
        { id: "quiet-hours", title: "Evening quiet hours", attributes: [], deontic: "must-not", aim: "play amplified music outdoors",
          conditions: "between 22:00 and 07:00", orElse: "a warning, then a fine", version: 1 },
        { id: "bike-lane-clearance", title: "Clear bike lanes", attributes: [], deontic: "must-not", aim: "park a delivery van in a marked bike lane",
          conditions: "along any Midtown avenue", orElse: "a fine and towing", version: 1 },
        { id: "sidewalk-seating", title: "Sidewalk seating", attributes: ["civilian"], deontic: "may", aim: "keep outdoor cafe tables on the sidewalk",
          conditions: "until 22:00 while leaving two meters clear", orElse: "", version: 1 },
      ],
    },
    agenda: [
      { kind: "enact", id: "park-care", tick: 24, by: mayor, rule: { id: "park-care", title: "Keep Bryant Park clean", attributes: [],
        deontic: "must-not", aim: "leave litter in public parks", conditions: "at any time", orElse: "a fine" } },
      { kind: "report", id: "bike-lane-report", tick: 48, by: officer, ruleId: "bike-lane-clearance",
        ...(subject ? { subject } : {}), note: "A delivery van blocked the Eighth Avenue bike lane." },
    ],
  };
}

/** Midtown Manhattan, New York society with 20 households, iconic skyscrapers, MTA transit and civic board. */
export function newYorkSociety(): Society {
  const districts: Team[] = DISTRICTS.map((d) => ({
    ...teamFields(d.id, d.name, null, d.color),
    groupType: "Circle",
    description: d.name + " in Midtown Manhattan.",
    dynamics: "Residents share avenues, subway entrances, plazas and parks.",
    mapSymbol: "district",
    localRoomServers: true,
    networks: [{
      id: "midtown-wire",
      name: "Midtown wire",
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: 18886 },
        auth: { mode: "open", public_read: false },
        store: { kind: "memory" },
        human_ingress: false,
        direct_messages: false,
      },
      rooms: [],
    }],
  }));

  const orgById = new Map<string, Team>();
  const homes: Team[] = [];
  const people: Person[] = [];
  const relations: Relation[] = [];
  let relIndex = 0;

  const ensureOrg = (d: DistrictSpec, id: string, name: string, use: string | undefined, symbol: "office" | "school"): void => {
    if (orgById.has(id)) return;
    orgById.set(id, {
      ...teamFields(id, name, d.id, d.color),
      groupType: "Organization",
      description: name + " in " + d.name + ".",
      dynamics: "Colleagues collaborate during Midtown business hours.",
      mapSymbol: symbol,
      ...(use ? { buildingUse: use } : {}),
      cityDistrict: d.id,
    });
  };

  for (let h = 0; h < 20; h++) {
    const d = DISTRICTS[Math.floor(h / 5)]!;
    const homeId = "home-" + (h + 1);
    const homeName = "Apartment " + (h + 1);
    homes.push({
      ...teamFields(homeId, homeName, d.id, d.color),
      groupType: "Household",
      description: "Midtown apartment household in " + d.name + ".",
      dynamics: "Members share morning commutes and evening routines.",
    });

    const w1 = d.workplaces[h % d.workplaces.length]!;
    const w2 = d.workplaces[(h + 1) % d.workplaces.length]!;
    ensureOrg(d, w1.id, w1.name, w1.use, "office");
    ensureOrg(d, w2.id, w2.name, w2.use, "office");
    ensureOrg(d, d.school.id, d.school.name, undefined, "school");

    const dep = DEPARTURES[h % DEPARTURES.length]!;
    const dep2 = SECOND_DEPARTURES[h % SECOND_DEPARTURES.length]!;
    const ret = RETURNS[h % RETURNS.length]!;
    const mode1 = TRAVEL_MODES[h % TRAVEL_MODES.length]!;
    const mode2 = TRAVEL_MODES[(h + 1) % TRAVEL_MODES.length]!;
    const a1Name = FIRST_ADULTS[h]!, a2Name = SECOND_ADULTS[h]!, c1Name = CHILDREN[h]!;
    const a1Id = slug(a1Name), a2Id = slug(a2Name), c1Id = slug(c1Name);

    const adultTrips = (workId: string, mode: string, park: boolean, departure = dep): Trip[] => {
      const channel = MODE_CHANNEL[mode] ?? "Street signage";
      const list: Trip[] = [
        { id: "out", from: homeId, to: workId, departure, mode, minutes: 15, channels: [channel] },
      ];
      if (park) {
        list.push(
          { id: "lunch-out", from: workId, to: d.park.id, departure: "12:15", mode: "Walk", minutes: 10, channels: ["Street signage"] },
          { id: "lunch-back", from: d.park.id, to: workId, departure: "12:50", mode: "Walk", minutes: 10, channels: ["Street signage"] },
        );
      }
      list.push({ id: "back", from: workId, to: homeId, departure: ret, mode, minutes: 15, channels: [channel] });
      return list;
    };

    const makePerson = (
      id: string, name: string, role: string, householdRole: "adult" | "child", workId: string, trips: Trip[], traitOffset: number,
    ): Person => ({
      id, name, role, householdRole, teamIds: [homeId, workId],
      traits: [TRAITS[(h + traitOffset) % TRAITS.length]!],
      story: name + " lives in " + homeName + " in " + d.name + ", Midtown Manhattan.",
      goal: "Complete daily work and coordinate with Midtown neighbors.",
      instructions: "Work at " + (orgById.get(workId)?.name ?? workId) + " and return to " + homeName + ".",
      runtime: { name: "picoclaw" },
      tools: [],
      trips,
    });

    people.push(makePerson(a1Id, a1Name, w1.role, "adult", w1.id, adultTrips(w1.id, mode1, h % 2 === 0, dep), 0));
    people.push(makePerson(a2Id, a2Name, h % 4 === 3 ? "Teacher" : w2.role, "adult",
      h % 4 === 3 ? d.school.id : w2.id, adultTrips(h % 4 === 3 ? d.school.id : w2.id, mode2, false, dep2), 1));
    relations.push({ id: "rel-" + relIndex++, from: a1Id, to: a2Id, type: "Is partnered with", note: "" });

    if (h % 4 !== 3) {
      const childDep = CHILD_DEPARTURES[h % CHILD_DEPARTURES.length]!;
      const childTrips: Trip[] = [
        { id: "out", from: homeId, to: d.school.id, departure: childDep, mode: "Walk", minutes: 12, channels: ["Street signage"] },
        { id: "back", from: d.school.id, to: homeId, departure: "15:05", mode: "Walk", minutes: 12, channels: ["Street signage"] },
      ];
      people.push(makePerson(c1Id, c1Name, "Student", "child", d.school.id, childTrips, 2));
      relations.push(
        { id: "rel-" + relIndex++, from: a1Id, to: c1Id, type: "Cares for", note: "" },
        { id: "rel-" + relIndex++, from: a2Id, to: c1Id, type: "Cares for", note: "" },
      );
      if (h < EXTRA_CHILDREN.length && h % 2 === 1) {
        const c2Name = EXTRA_CHILDREN[h]!, c2Id = slug(c2Name);
        people.push(makePerson(c2Id, c2Name, "Student", "child", d.school.id, structuredClone(childTrips), 3));
        relations.push(
          { id: "rel-" + relIndex++, from: a1Id, to: c2Id, type: "Cares for", note: "" },
          { id: "rel-" + relIndex++, from: c1Id, to: c2Id, type: "Is family of", note: "" },
        );
      }
    }
  }

  const orgs = [...orgById.values()];
  for (const district of districts) {
    const children = [...orgs, ...homes].filter((t) => t.parentId === district.id);
    if (district.networks?.[0]) {
      district.networks[0].rooms = children.map((g) => ({
        id: g.id, members: [g.id], visibility: "private", write_policy: "members",
      }));
    }
  }

  const outdoorPlaces: OutdoorPlace[] = DISTRICTS.map((d) => ({
    id: d.park.id, name: d.park.name, kind: "park", district: d.id,
  }));

  const transitLines = cityTransitLineSpecs("new-york");
  const society: Society = {
    id: "new-york",
    name: "Midtown Manhattan, New York",
    description: people.length + " residents in 20 households across Midtown Manhattan, from Empire State Building and Herald Square to Bryant Park, Times Square, Chrysler Building, Grand Central and Rockefeller Center.",
    prompt: "# Midtown Manhattan, New York\n\nReal Midtown street grid from 32nd to 52nd Street with skyscrapers, MTA subways, buses, yellow cabs and civic governance.\n",
    projectType: "society",
    sceneRenderer: "new-york",
    worldLayout: "new-york",
    behavior: "behavior/modern-city",
    population: "population/new-york-midtown",
    liveWeather: { mode: "climate", preset: "new-york" },
    liveSession: {
      speed: 60,
      publicTransport: transitLines.length ? { lines: transitLines } : { buses: {}, rail: { mode: "train" } },
    },
    polities: [{ id: "nyc", name: "City of New York" }],
    districts: DISTRICTS.map((d) => ({ id: d.id, name: d.name, polityId: "nyc" })),
    teams: [...districts, ...orgs, ...homes],
    outdoorPlaces,
    people,
    relations,
  };

  addMidtownCouncil(society, DISTRICTS[0]!);
  return society;
}

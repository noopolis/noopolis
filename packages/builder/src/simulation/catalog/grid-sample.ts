// Neutral procedural societies on the generic City and Metropolis street grids, for grid skin previews
// and focused grid-engine tests. Uses no real city or neighborhood names.
import { defaultCivicRoles, teamFields, type OutdoorPlace, type Person, type Relation, type Society, type Team, type Trip } from "@noopolis/model";
import { applyWorldActivities } from "../world/index.ts";

export interface GridSocietyOptions {
  id?: string;
  name?: string;
  layout?: "city" | "metropolis";
  government?: boolean;
  venues?: boolean;
}

interface QuarterSpec {
  id: string;
  name: string;
  color: string;
  school: { id: string; name: string };
  workplaces: readonly { id: string; name: string; use: string; role: string }[];
  park: { id: string; name: string };
}

const QUARTERS: readonly QuarterSpec[] = [
  {
    id: "north",
    name: "North",
    color: "green",
    school: { id: "north-school", name: "North School" },
    workplaces: [
      { id: "north-press", name: "North Printshop", use: "press", role: "Printer" },
      { id: "north-clinic", name: "North Clinic", use: "clinic", role: "Nurse" },
      { id: "north-bakery", name: "North Bakery", use: "cafe", role: "Baker" },
    ],
    park: { id: "north-park", name: "North Park" },
  },
  {
    id: "east",
    name: "East",
    color: "gold",
    school: { id: "east-school", name: "East School" },
    workplaces: [
      { id: "east-market", name: "East Market", use: "market", role: "Market vendor" },
      { id: "east-studio", name: "East Studio", use: "office", role: "Designer" },
    ],
    park: { id: "east-park", name: "East Park" },
  },
  {
    id: "south",
    name: "South",
    color: "coral",
    school: { id: "south-school", name: "South School" },
    workplaces: [
      { id: "south-pharmacy", name: "South Pharmacy", use: "clinic", role: "Pharmacist" },
      { id: "south-library", name: "South Library", use: "library", role: "Librarian" },
    ],
    park: { id: "south-park", name: "South Park" },
  },
  {
    id: "west",
    name: "West",
    color: "blue",
    school: { id: "west-school", name: "West School" },
    workplaces: [
      { id: "west-workshop", name: "West Workshop", use: "workshop", role: "Technician" },
      { id: "west-depot", name: "West Transit Depot", use: "depot", role: "Dispatcher" },
    ],
    park: { id: "west-park", name: "West Park" },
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

const TRAVEL_MODES: readonly string[] = ["Walk", "Bicycle", "Bicycle", "Bus", "Bicycle", "Train"];
const MODE_CHANNEL: Record<string, string> = {
  Walk: "Noticeboard",
  Bicycle: "Cycleway signs",
  Bus: "Bus-stop bulletin",
  Train: "Station display",
};
const TRAITS: readonly string[] = ["Methodical", "Curious", "Patient", "Practical", "Sociable", "Observant"];
const DEPARTURES: readonly string[] = ["07:30", "07:45", "08:00", "08:15", "08:30"];
const SECOND_DEPARTURES: readonly string[] = ["07:38", "07:53", "08:08", "08:23", "08:38"];
const CHILD_DEPARTURES: readonly string[] = ["08:02", "08:06", "08:10", "08:14", "08:18"];
const RETURNS: readonly string[] = ["16:45", "17:00", "17:15", "17:30", "13:00"];
const MAX_HOUSEHOLDS = 20;

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function addMunicipalCouncil(project: Society, quarter: QuarterSpec): void {
  const sites = [
    { id: "city-hall", name: "City Hall", use: "city-hall", role: "Mayor", civic: "mayor" as const },
    { id: "courthouse", name: "Courthouse", use: "courthouse", role: "Judge", civic: "judge" as const },
    { id: "police-station", name: "Police Station", use: "police-station", role: "Police officer", civic: "police" as const },
    { id: "civic-plaza", name: "Civic Plaza", use: "plaza", role: "Plaza steward", civic: "civilian" as const },
  ];
  const adults = project.people.filter((p) => p.householdRole === "adult");
  if (adults.length < sites.length) return;
  const assigned: Record<string, string> = {};
  const district = project.teams.find((t) => t.id === quarter.id);
  for (const [i, site] of sites.entries()) {
    const person = adults[i]!;
    assigned[site.id] = person.id;
    project.teams.push({
      ...teamFields(site.id, site.name, quarter.id, "gold"),
      groupType: "Organization",
      description: site.name + " serving the grid quarters.",
      dynamics: "Staff and visitors meet during opening hours.",
      mapSymbol: "office",
      buildingUse: site.use,
      cityDistrict: quarter.id,
    });
    const oldWork = person.teamIds[1];
    person.teamIds = [person.teamIds[0]!, site.id];
    person.role = site.role;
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
  const mayor = assigned["city-hall"]!, officer = assigned["police-station"]!, judge = assigned["courthouse"]!;
  for (const person of project.people) {
    person.civicRole = person.id === mayor ? "mayor" : person.id === officer ? "police" : person.id === judge ? "judge" : "civilian";
  }
  const subject = project.people.find((p) => p.civicRole === "civilian")?.id;
  project.civics = {
    roles: structuredClone([...defaultCivicRoles]),
    government: { name: "Municipal Council", seat: "city-hall" },
    rulebook: {
      name: "Municipal Code",
      rules: [
        { id: "quiet-hours", title: "Evening quiet hours", attributes: [], deontic: "must-not", aim: "play amplified music outdoors",
          conditions: "between 22:00 and 07:00", orElse: "a warning, then a fine", version: 1 },
        { id: "cycle-lane-clearance", title: "Clear cycle lanes", attributes: [], deontic: "must-not", aim: "park a delivery van on a marked cycle lane",
          conditions: "along any avenue", orElse: "a fine and towing", version: 1 },
        { id: "sidewalk-seating", title: "Sidewalk seating", attributes: ["civilian"], deontic: "may", aim: "keep outdoor tables on the pavement",
          conditions: "until 22:00 while leaving two meters clear", orElse: "", version: 1 },
      ],
    },
    agenda: [
      { kind: "enact", id: "park-care", tick: 24, by: mayor, rule: { id: "park-care", title: "Keep parks clean", attributes: [],
        deontic: "must-not", aim: "leave litter in public parks", conditions: "at any time", orElse: "a fine" } },
      { kind: "report", id: "cycle-lane-report", tick: 48, by: officer, ruleId: "cycle-lane-clearance",
        ...(subject ? { subject } : {}), note: "A delivery van blocked the marked cycle lane." },
    ],
  };
}

/** Builds a neutral procedural society on the generic City or Metropolis grid with 1 to 20 households. */
export function gridSociety(households = MAX_HOUSEHOLDS, options: GridSocietyOptions = {}): Society {
  if (!Number.isSafeInteger(households) || households < 1 || households > MAX_HOUSEHOLDS)
    throw Error("Choose between 1 and " + MAX_HOUSEHOLDS + " households.");
  const layout = options.layout ?? "city";
  const quarterCount = Math.min(QUARTERS.length, Math.ceil(households / 5));
  const activeQuarters = QUARTERS.slice(0, quarterCount);
  const districts: Team[] = activeQuarters.map((q) => ({
    ...teamFields(q.id, q.name, null, q.color),
    groupType: "Circle",
    description: q.name + " quarter on the street grid.",
    dynamics: "Residents share local streets, schools and parks.",
    mapSymbol: "district",
    localRoomServers: true,
    networks: [{
      id: "local-wire",
      name: "Local wire",
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: 18883 },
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

  const ensureOrg = (q: QuarterSpec, id: string, name: string, use: string | undefined, symbol: "office" | "school"): void => {
    if (orgById.has(id)) return;
    orgById.set(id, {
      ...teamFields(id, name, q.id, q.color),
      groupType: "Organization",
      description: name + " in the " + q.name + " quarter.",
      dynamics: "Members collaborate during daytime hours.",
      mapSymbol: symbol,
      ...(use ? { buildingUse: use } : {}),
      cityDistrict: q.id,
    });
  };

  for (let h = 0; h < households; h++) {
    const q = activeQuarters[Math.floor(h / 5)]!;
    const homeId = "home-" + (h + 1);
    const homeName = "Household " + (h + 1);
    homes.push({
      ...teamFields(homeId, homeName, q.id, q.color),
      groupType: "Household",
      description: "Residential household in the " + q.name + " quarter.",
      dynamics: "Members share morning and evening routines.",
    });

    const w1 = q.workplaces[h % q.workplaces.length]!;
    const w2 = q.workplaces[(h + 1) % q.workplaces.length]!;
    ensureOrg(q, w1.id, w1.name, w1.use, "office");
    ensureOrg(q, w2.id, w2.name, w2.use, "office");
    ensureOrg(q, q.school.id, q.school.name, undefined, "school");

    const dep = DEPARTURES[h % DEPARTURES.length]!;
    const dep2 = SECOND_DEPARTURES[h % SECOND_DEPARTURES.length]!;
    const ret = RETURNS[h % RETURNS.length]!;
    const mode1 = TRAVEL_MODES[h % TRAVEL_MODES.length]!;
    const mode2 = TRAVEL_MODES[(h + 1) % TRAVEL_MODES.length]!;
    const a1Name = FIRST_ADULTS[h]!, a2Name = SECOND_ADULTS[h]!, c1Name = CHILDREN[h]!;
    const a1Id = slug(a1Name), a2Id = slug(a2Name), c1Id = slug(c1Name);

    const adultTrips = (workId: string, mode: string, park: boolean, departure = dep): Trip[] => {
      const channel = MODE_CHANNEL[mode] ?? "Noticeboard";
      const list: Trip[] = [
        { id: "out", from: homeId, to: workId, departure, mode, minutes: 15, channels: [channel] },
      ];
      if (park) {
        list.push(
          { id: "lunch-out", from: workId, to: q.park.id, departure: "12:15", mode: "Walk", minutes: 10, channels: ["Noticeboard"] },
          { id: "lunch-back", from: q.park.id, to: workId, departure: "12:50", mode: "Walk", minutes: 10, channels: ["Noticeboard"] },
        );
      }
      list.push({ id: "back", from: workId, to: homeId, departure: ret, mode, minutes: 15, channels: [channel] });
      return list;
    };

    const makePerson = (
      id: string,
      name: string,
      role: string,
      householdRole: "adult" | "child",
      workId: string,
      trips: Trip[],
      traitOffset: number,
    ): Person => ({
      id,
      name,
      role,
      householdRole,
      teamIds: [homeId, workId],
      traits: [TRAITS[(h + traitOffset) % TRAITS.length]!],
      story: name + " lives in " + homeName + " in the " + q.name + " quarter.",
      goal: "Complete daily routines and coordinate with neighbors.",
      instructions: "Work at " + (orgById.get(workId)?.name ?? workId) + " and return to " + homeName + ".",
      runtime: { name: "picoclaw" },
      tools: [],
      trips,
    });

    const hasParks = households >= 4;
    people.push(makePerson(a1Id, a1Name, w1.role, "adult", w1.id, adultTrips(w1.id, mode1, hasParks && h % 2 === 0, dep), 0));
    people.push(makePerson(a2Id, a2Name, h % 4 === 3 ? "Teacher" : w2.role, "adult",
      h % 4 === 3 ? q.school.id : w2.id, adultTrips(h % 4 === 3 ? q.school.id : w2.id, mode2, false, dep2), 1));
    relations.push({ id: "rel-" + relIndex++, from: a1Id, to: a2Id, type: "Is partnered with", note: "" });

    if (h % 4 !== 3) {
      const childDep = CHILD_DEPARTURES[h % CHILD_DEPARTURES.length]!;
      const childTrips: Trip[] = [
        { id: "out", from: homeId, to: q.school.id, departure: childDep, mode: "Walk", minutes: 12, channels: ["Noticeboard"] },
        { id: "back", from: q.school.id, to: homeId, departure: "15:05", mode: "Walk", minutes: 12, channels: ["Noticeboard"] },
      ];
      people.push(makePerson(c1Id, c1Name, "Student", "child", q.school.id, childTrips, 2));
      relations.push(
        { id: "rel-" + relIndex++, from: a1Id, to: c1Id, type: "Cares for", note: "" },
        { id: "rel-" + relIndex++, from: a2Id, to: c1Id, type: "Cares for", note: "" },
      );
      if (h < EXTRA_CHILDREN.length && h % 2 === 1) {
        const c2Name = EXTRA_CHILDREN[h]!, c2Id = slug(c2Name);
        people.push(makePerson(c2Id, c2Name, "Student", "child", q.school.id, structuredClone(childTrips), 3));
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

  const outdoorPlaces: OutdoorPlace[] = households >= 4
    ? activeQuarters.map((q) => ({ id: q.park.id, name: q.park.name, kind: "park", district: q.id }))
    : [];

  const defaultId = households === MAX_HOUSEHOLDS ? "grid-" + layout : "grid-" + layout + "-" + households;
  const defaultName = options.name ?? (layout === "metropolis" ? "Dense Metropolis Grid" : "Open City Grid");
  const society: Society = {
    id: options.id ?? defaultId,
    name: defaultName,
    description: people.length + " residents in " + households + (households === 1 ? " household" : " households") +
      " across " + activeQuarters.map((q) => q.name).join(", ") + ".",
    prompt: "# " + defaultName + "\n\nGeneric street grid with households, workplaces, schools and parks.\n",
    projectType: "society",
    sceneRenderer: layout,
    worldLayout: layout,
    liveSession: { publicTransport: { buses: {}, rail: { mode: "train" } } },
    teams: [...districts, ...orgs, ...homes],
    outdoorPlaces,
    people,
    relations,
  };

  if (options.government) addMunicipalCouncil(society, activeQuarters[0]!);

  if (options.venues) {
    for (const person of society.people) {
      const out = person.trips?.find((t) => t.id === "out"), back = person.trips?.find((t) => t.id === "back");
      if (out && back) person.trips = [out, back];
    }
    const taken = new Set<string>();
    const staffFor = (districtId: string): Person | undefined => {
      const homeIn = new Set(homes.filter((t) => t.parentId === districtId).map((t) => t.id));
      return society.people.find((p) => !taken.has(p.id) && p.householdRole === "adult" && homeIn.has(p.teamIds[0] ?? "") && p.trips?.length === 2)
        ?? society.people.find((p) => !taken.has(p.id) && p.householdRole === "adult" && p.trips?.length === 2);
    };
    const entries: [id: string, name: string, district: string, use: string, role: string][] = activeQuarters.map((q) => [
      q.id + "-diner", q.name + " Diner", q.id, "restaurant", "Cook",
    ]);
    entries.push(["central-mall", "Central Market Hall", activeQuarters[0]!.id, "mall", "Shop assistant"]);
    for (const [id, name, districtId, use, role] of entries) {
      const worker = staffFor(districtId);
      const out = worker?.trips?.[0], back = worker?.trips?.[1];
      if (!worker || !out || !back) continue;
      taken.add(worker.id);
      society.teams.push({
        ...teamFields(id, name, districtId, "coral"),
        groupType: "Organization",
        description: "Local dining and shopping in " + districtId + ".",
        dynamics: "Staff and guests meet over the day.",
        mapSymbol: "office",
        buildingUse: use,
        cityDistrict: districtId,
      });
      worker.teamIds = [worker.teamIds[0]!, id];
      worker.role = role;
      worker.trips = [{ ...out, to: id }, { ...back, from: id }];
    }
    return applyWorldActivities(society, { restaurantMeals: true, mallVisits: true });
  }

  return society;
}

/** Neutral procedural society on the generic Metropolis street grid with 1 to 20 households. */
export const metropolisGrid = (households = MAX_HOUSEHOLDS, options: Omit<GridSocietyOptions, "layout"> = {}): Society =>
  gridSociety(households, { ...options, layout: "metropolis" });

/** Neutral preview society on the generic City street grid. */
export const cityGridPreview = (): Society => gridSociety(MAX_HOUSEHOLDS, { id: "city-grid", name: "Open City Grid", layout: "city" });

/** Neutral preview society on the generic Metropolis street grid with civic buildings. */
export const metropolisGridPreview = (): Society =>
  gridSociety(MAX_HOUSEHOLDS, { id: "metropolis-grid", name: "Dense Metropolis Grid", layout: "metropolis", government: true });

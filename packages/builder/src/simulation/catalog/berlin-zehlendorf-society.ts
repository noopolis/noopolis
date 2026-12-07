// Berlin-Zehlendorf (Mexikoplatz) leafy suburban society: four real quarters around S-Bahnhof Mexikoplatz,
// Waldsee, Beerenstrasse and Schlachtensee with 20 detached-house households (preserving the cast from the
// former Open City Grid preset), local schools, high-street shops, gardens and the S1 commuter rail line.
import {
  teamFields,
  type OutdoorPlace, type Person, type Relation, type Society, type Team, type Trip,
} from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";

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
    id: "mexikoplatz",
    name: "Mexikoplatz & Lindenthaler Allee",
    color: "green",
    school: { id: "zinnowwald-schule", name: "Zinnowwald-Grundschule" },
    workplaces: [
      { id: "mexikoplatz-druckerei", name: "Mexikoplatz Druckerei", use: "press", role: "Printer" },
      { id: "mexikoplatz-praxis", name: "Arztpraxis am Mexikoplatz", use: "clinic", role: "Nurse" },
      { id: "mexikoplatz-baeckerei", name: "Bäckerei am Mexikoplatz", use: "cafe", role: "Baker" },
    ],
    park: { id: "mexikoplatz-garten", name: "Mexikoplatz" },
  },
  {
    id: "waldsee",
    name: "Waldsee & Argentinische Allee",
    color: "gold",
    school: { id: "halvorsen-schule", name: "Gail-S.-Halvorsen-Schule" },
    workplaces: [
      { id: "waldsee-markt", name: "Wochenmarkt Argentinische Allee", use: "market", role: "Market vendor" },
      { id: "haus-am-waldsee", name: "Haus am Waldsee", use: "office", role: "Designer" },
    ],
    park: { id: "paul-mebes-park", name: "Paul-Mebes-Park" },
  },
  {
    id: "beerenstrasse",
    name: "Beerenstraße & Limastraße",
    color: "coral",
    school: { id: "nord-schule", name: "Nord-Grundschule Zehlendorf" },
    workplaces: [
      { id: "beerenstrasse-apotheke", name: "Apotheke Beerenstraße", use: "clinic", role: "Pharmacist" },
      { id: "zehlendorf-bibliothek", name: "Stadtteilbibliothek Zehlendorf", use: "library", role: "Librarian" },
    ],
    park: { id: "jugendstilpark", name: "Jugendstilpark" },
  },
  {
    id: "schlachtensee",
    name: "Schlachtensee & Spanische Allee",
    color: "blue",
    school: { id: "schlachtensee-schule", name: "Grundschule am Schlachtensee" },
    workplaces: [
      { id: "radsport-mexikoplatz", name: "Radsport am Mexikoplatz", use: "workshop", role: "Technician" },
      { id: "s-mexikoplatz", name: "S-Bahnhof Mexikoplatz", use: "depot", role: "Dispatcher" },
      { id: "johanneskirche", name: "Johanneskirche Schlachtensee", use: "temple", role: "Cantor" },
    ],
    park: { id: "paul-ernst-park", name: "Paul-Ernst-Park" },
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
  Walk: "Kiez noticeboard",
  Bicycle: "Cycleway signs",
  Bus: "BVG bus display",
  Train: "S-Bahn display",
};
const TRAITS: readonly string[] = ["Methodical", "Curious", "Patient", "Practical", "Sociable", "Observant"];
const DEPARTURES: readonly string[] = ["07:30", "07:45", "08:00", "08:15", "08:30"];
const SECOND_DEPARTURES: readonly string[] = ["07:38", "07:53", "08:08", "08:23", "08:38"];
const CHILD_DEPARTURES: readonly string[] = ["08:02", "08:06", "08:10", "08:14", "08:18"];
const RETURNS: readonly string[] = ["16:45", "17:00", "17:15", "17:30", "17:45"];
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Leafy Berlin-Zehlendorf suburb around S-Bahnhof Mexikoplatz with 20 households, villas, schools and S1 rail. */
export function berlinZehlendorfSociety(): Society {
  const districts: Team[] = QUARTERS.map((q) => ({
    ...teamFields(q.id, q.name, null, q.color),
    groupType: "Circle",
    description: q.name + " in Berlin-Zehlendorf.",
    dynamics: "Neighbors share leafy residential streets, local schools, high-street shops and parks.",
    mapSymbol: "district",
    localRoomServers: true,
    networks: [{
      id: "zehlendorf-wire",
      name: "Zehlendorf wire",
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: 18887 },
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
      description: name + " in " + q.name + ".",
      dynamics: "Neighbors and staff collaborate during daytime hours.",
      mapSymbol: symbol,
      ...(use ? { buildingUse: use } : {}),
      cityDistrict: q.id,
    });
  };

  for (let h = 0; h < 20; h++) {
    const q = QUARTERS[Math.floor(h / 5)]!;
    const homeId = "home-" + (h + 1);
    const homeName = "Haus " + (h + 1);
    homes.push({
      ...teamFields(homeId, homeName, q.id, q.color),
      groupType: "Household",
      description: "Detached family house with garden in " + q.name + ".",
      dynamics: "Members share morning school runs, commutes and garden evenings.",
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
      const channel = MODE_CHANNEL[mode] ?? "Kiez noticeboard";
      const list: Trip[] = [
        { id: "out", from: homeId, to: workId, departure, mode, minutes: 15, channels: [channel] },
      ];
      if (park) {
        list.push(
          { id: "lunch-out", from: workId, to: q.park.id, departure: "12:15", mode: "Walk", minutes: 10, channels: ["Kiez noticeboard"] },
          { id: "lunch-back", from: q.park.id, to: workId, departure: "12:50", mode: "Walk", minutes: 10, channels: ["Kiez noticeboard"] },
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
      story: name + " lives in " + homeName + " in " + q.name + ", Berlin-Zehlendorf.",
      goal: "Complete daily routines and coordinate with Zehlendorf neighbors.",
      instructions: "Work at " + (orgById.get(workId)?.name ?? workId) + " and return to " + homeName + ".",
      runtime: { name: "picoclaw" },
      tools: [],
      trips,
    });

    people.push(makePerson(a1Id, a1Name, w1.role, "adult", w1.id, adultTrips(w1.id, mode1, h % 2 === 0, dep), 0));
    people.push(makePerson(a2Id, a2Name, h % 4 === 3 ? "Teacher" : w2.role, "adult",
      h % 4 === 3 ? q.school.id : w2.id, adultTrips(h % 4 === 3 ? q.school.id : w2.id, mode2, false, dep2), 1));
    relations.push({ id: "rel-" + relIndex++, from: a1Id, to: a2Id, type: "Is partnered with", note: "" });

    if (h % 4 !== 3) {
      const childDep = CHILD_DEPARTURES[h % CHILD_DEPARTURES.length]!;
      const childTrips: Trip[] = [
        { id: "out", from: homeId, to: q.school.id, departure: childDep, mode: "Walk", minutes: 12, channels: ["Kiez noticeboard"] },
        { id: "back", from: q.school.id, to: homeId, departure: "15:05", mode: "Walk", minutes: 12, channels: ["Kiez noticeboard"] },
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

  const outdoorPlaces: OutdoorPlace[] = QUARTERS.map((q) => ({
    id: q.park.id, name: q.park.name, kind: "park", district: q.id,
  }));

  const transitLines = cityTransitLineSpecs("berlin-zehlendorf");
  return {
    id: "berlin-zehlendorf",
    name: "Zehlendorf, Berlin",
    description: people.length + " residents in 20 households across leafy Berlin-Zehlendorf around S-Bahnhof Mexikoplatz, Waldsee, Beerenstraße and Schlachtensee.",
    prompt: "# Zehlendorf, Berlin\n\nLeafy Berlin suburb with detached villas, gardens, local schools, high-street shops and S1 commuter rail at Mexikoplatz.\n",
    projectType: "society",
    sceneRenderer: "berlin",
    worldLayout: "berlin-zehlendorf",
    behavior: "behavior/modern-city",
    population: "population/berlin-zehlendorf",
    liveWeather: { mode: "climate", preset: "berlin" },
    liveSession: {
      speed: 60,
      publicTransport: transitLines.length ? { lines: transitLines } : { buses: {}, rail: { mode: "train" } },
    },
    polities: [{ id: "land-berlin", name: "Land Berlin" }],
    districts: QUARTERS.map((q) => ({ id: q.id, name: q.name, polityId: "land-berlin" })),
    teams: [...districts, ...orgs, ...homes],
    outdoorPlaces,
    people,
    relations,
  };
}

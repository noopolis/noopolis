// Imperial Rome (AD 320 under Constantine) as a world-agnostic society: eight Augustan regiones, anchored
// places and households (see rome-places.ts and rome-residents.ts), Senate of Rome civics and ADICO laws (including Lex Iulia
// Municipalis banning daytime supply carts), Moltnet local rooms, and authentic hour-by-hour Roman daily routines
// (dawn salutatio, morning Forum courts/markets/fountain water runs, afternoon thermae, evening cena, nightfall).
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Society, Team, Trip } from "@noopolis/model";
import { romeDistricts, romePlace, romePlaces, type RomePlace } from "./rome-places.ts";
import {
  romeExtendedFamilies, romeHouseholds, romeInterests, type RomanHousehold, type RomanResident,
} from "./rome-residents.ts";

const networkId = "roma-wire";
const polityId = "senatus-populusque-romanus";

const channels: Record<string, string> = {
  Walk: "Forum crier & street notice",
  Horse: "Lectica bearers & Forum escort",
  Cart: "Nocturnal annona cart (Lex Iulia)",
  Boat: "Tiber barge landing",
};

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function placeGroup(place: RomePlace): Team {
  return {
    ...group(place.id, place.name, place.district, "coral", "Organization", place.description,
      "Citizens, staff and attendants exchange news and coordinate civic and commercial affairs."),
    mapSymbol: "office", buildingUse: place.use, cityDistrict: place.district,
    affordances: structuredClone(place.affordances),
  };
}

function outdoorPlace(place: RomePlace): OutdoorPlace {
  return { id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) };
}

function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Roma wire", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18886 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: [channels[mode] ?? "Forum crier & street notice"], ...(party && { party }) });

// Hour-by-hour Roman daily rhythm (Martial Epigrams 4.8 & Lex Iulia Municipalis):
// - Dawn (06:00-07:30): clients attend salutatio at patron domus; slaves/wives fetch water from public lacus fountains.
// - Morning (07:30-13:00): Senate, law courts, temples, Forum business, markets, crafts.
// - Afternoon (13:30-16:30): Baths of Trajan (thermae) & spectacles (Colosseum, Circus Maximus, Theatre of Marcellus).
// - Evening (17:00-20:00): Cena at home or senatorial domus; nightfall.
// - Night (19:00-23:30 & pre-dawn 04:30-05:45): Vigiles fire patrols & nocturnal supply carts (Lex Iulia Municipalis).
const gardenOfDistrict: Readonly<Record<string, string>> = {
  "campus-martius": "cm-nemus-augusti", "forum-capitoline": "cm-nemus-augusti",
  transtiberim: "tr-horti-caesaris", aventine: "tr-horti-caesaris", "palatine-circus": "tr-horti-caesaris",
  esquiline: "eq-horti-maecenatis",
};

function romanRoutine(home: RomanHousehold, r: RomanResident, index: number): Trip[] {
  const stagger = (index % 4) * 8;
  const trips: Trip[] = [];

  // Nocturnal supply carters: wheeled carts run ONLY before sunrise and after the 10th hour (Lex Iulia Municipalis).
  if (r.stratum === "N") {
    const dest = r.place === "subura-pistrinum" ? "portus-horrea"
      : r.place === "tr-janiculum-watermills" ? "tr-cella-vinaria-nova"
      : r.place === "av-horrea-galbana" ? "av-porticus-aemilia"
      : "subura-macellum";
    trips.push(
      trip("predawn-cart-out", home.id, r.place, 275 + stagger, "Cart", 18),
      trip("predawn-cart-home", r.place, home.id, 330 + stagger, "Cart", 18),
      trip("dusk-cart-out", home.id, dest, 1070 + stagger, "Cart", 20),
      trip("dusk-cart-home", dest, home.id, 1170 + stagger, "Cart", 20),
    );
    return trips;
  }

  // Vigiles Urbani: morning inspection at barracks (06:35-07:00), midday rest, then dusk-to-night fire watch patrol.
  if (r.stratum === "V") {
    const patrolPost = home.district === "transtiberim" ? "tr-campus-codetanus"
      : home.district === "aventine" ? "av-piscina-publica"
      : home.district === "caelian" ? "ca-macellum"
      : home.district === "esquiline" ? "eq-forum-esquilinum"
      : home.district === "quirinal" ? "qu-area-thermarum"
      : "subura-lacus";
    trips.push(
      trip("morning-roll", home.id, r.place, 395 + stagger, "Walk", 14),
      trip("midday-rest", r.place, home.id, 540 + stagger, "Walk", 14),
      trip("night-watch-out", home.id, r.place, 1110 + stagger, "Walk", 14),
      trip("night-patrol", r.place, patrolPost, 1220 + stagger, "Walk", 12),
      trip("watch-return", patrolPost, home.id, 1340 + stagger, "Walk", 14),
    );
    return trips;
  }

  // Dawn salutatio (clients walking to patron domus 06:25-06:50, then proceeding to Forum courts 07:20-07:50)
  // or water fetching from a public lacus fountain (06:20-07:10) before staggered morning market/craft work (07:25-08:30).
  if (r.patronHome) {
    trips.push(
      trip("salutatio-out", home.id, r.patronHome, 385 + stagger, "Walk", 14),
      trip("morning-business", r.patronHome, r.place, 440 + stagger, "Walk", 14),
    );
  } else if (r.fountain) {
    trips.push(
      trip("fountain-water", home.id, r.fountain, 380 + stagger, "Walk", 12),
      trip("water-home", r.fountain, home.id, 415 + stagger, "Walk", 12),
      trip("morning-work", home.id, r.place, 450 + stagger * 2, r.mode, 16),
    );
  } else {
    const start = r.shift ? minuteOf(r.shift[0]) : r.stratum === "S" ? 445 + stagger * 2 : r.stratum === "P" ? 415 + stagger * 2 : 400 + stagger * 2;
    trips.push(trip("morning-work", home.id, r.place, start, r.mode, r.mode === "Walk" ? 16 : 12));
  }

  const workEnd = r.shift ? minuteOf(r.shift[1]) : r.stratum === "S" || r.stratum === "C" ? 780 + stagger : 810 + stagger;
  const bathTarget = home.district === "campus-martius"
    ? (index % 2 === 0 ? "cm-thermae-alexandrinae" : "cm-thermae-agrippae")
    : home.district === "transtiberim" ? "tr-balnea-ampelidis"
    : home.district === "aventine" ? "av-thermae-caracallae"
    : home.district === "caelian" ? "ca-thermae-severianae"
    : home.district === "esquiline" ? "eq-thermae-helenianae"
    : home.district === "quirinal" ? "qu-thermae-diocletiani"
    : "rome-thermae";
  if (r.baths && r.place !== bathTarget && r.place !== "rome-thermae" && workEnd <= 840) {
    // Straight from morning business to the afternoon thermae (hours 7 to 9), then home for cena.
    trips.push(
      trip("afternoon-baths", r.place, bathTarget, workEnd, r.mode === "Boat" ? "Walk" : r.mode, 16),
      trip("home-for-cena", bathTarget, home.id, 975 + stagger, r.mode === "Boat" ? "Walk" : r.mode, 16),
    );
  } else if (!r.shift && !r.baths && workEnd <= 840) {
    // Whoever skips the baths walks in the public garden nearest home until cena.
    const garden = gardenOfDistrict[home.district] ?? "eq-campus-esquilinus";
    trips.push(
      trip("garden-walk", r.place, garden, workEnd, r.mode, 16),
      trip("home-for-cena", garden, home.id, 975 + stagger, r.mode, 16),
    );
  } else {
    trips.push(trip("home-return", r.place, home.id, workEnd, r.mode, 16));
  }

  // Evening cena gathering for senators (hour 10 to 12, returning before late night).
  if (r.stratum === "S" && index % 2 === 0) {
    const host = home.id === "domus-valerii" ? "domus-aurelii" : "domus-valerii";
    trips.push(
      trip("cena-out", home.id, host, 1055 + stagger, "Walk", 14),
      trip("cena-home", host, home.id, 1215 + stagger, "Walk", 14),
    );
  }
  return trips;
}

function buildPerson(home: RomanHousehold, r: RomanResident, index: number): Person {
  const id = r.id ?? slug(r.name);
  const area = romeDistricts.find((d) => d.id === home.district)?.name ?? home.district;
  const site = romePlace(r.place);
  const [hobby, goal] = romeInterests[r.trait] ?? ["strolling through the Forum Romanum", "meet a patron before noon"];
  const transportNote = r.mode === "Horse" ? "travels by litter (lectica) or mount"
    : r.mode === "Cart" ? "hauls nocturnal supply carts under the Lex Iulia Municipalis"
    : r.mode === "Boat" ? "works the Tiber river barges"
    : "walks the basalt streets of Rome";
  return {
    id, name: r.name, role: r.role, householdRole: "adult", teamIds: site.outdoor ? [home.id] : [home.id, r.place], tools: [],
    civicRole: r.civicRole,
    traits: [r.trait, r.stratum === "N" ? "Nocturnal carter" : "On foot"],
    story: `${r.name} lives at ${home.name} (${home.address}) in ${area}, serves as ${r.role.toLowerCase()} at ${site.name}, and ${transportNote}. A favourite pastime is ${hobby}.`,
    goal: `This week, ${goal}.`,
    instructions: `Use your household room for domestic affairs${site.outdoor ? "" : ` and your ${site.name} room for daytime business`}. Distinguish what you saw in the Forum from rumour.`,
    trips: romanRoutine(home, r, index),
  };
}

/** Imperial Rome (AD 320 under Constantine): eight Augustan regiones, Senate civics. */
export function romeSociety(): Society {
  const s: Society = {
    id: "rome", name: "Imperial Rome (AD 320)", projectType: "society", description: "",
    liveSession: { simSecondsPerTick: 30, startMinute: 630 },
    liveWeather: { mode: "climate", preset: "rome" },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: polityId, name: "Senatus Populusque Romanus" }],
    districts: romeDistricts.map(({ id, name }) => ({ id, name, polityId })),
    prompt: "# Imperial Rome (AD 320)\n\nRome under Constantine I across Regiones I, II, III, IV, V, VII, VIII, IX, X, XI, XII, XIII and XIV: Forum Romanum, Imperial Fora, Campus Martius, Transtiberim and Insula Tiberina, Aventine, Emporium, Testaccio and Piscina Publica (Baths of Caracalla, Porticus Aemilia, Horrea Galbana, Pyramid of Cestius, Temples of Diana Aventina and Jupiter Dolichenus, Santa Prisca and Caracalla Mithraea, Castra Cohortis IV Vigilum, Aurelian Walls), the Caelian and Porta Capena (Temple of Divus Claudius, Macellum Magnum, Castra Peregrina, the Lateran Basilica under construction, Case Romane and the Aurelian gates), Palatine, Colosseum, Circus Maximus, Capitoline, Subura and the Tiber bridges. Live by the Roman day: dawn salutatio and fountain water runs, morning courts and trade, afternoon thermae, evening cena, and night vigiles patrols.\n",
  };
  for (const d of romeDistricts) {
    s.teams.push(group(d.id, d.name, null, "gold", "Circle", `${d.description} Main ways: ${d.streets}.`,
      "Citizens, clients and magistrates share news across this regio."));
  }
  for (const place of romePlaces) {
    if (place.outdoor) s.outdoorPlaces?.push(outdoorPlace(place));
    else s.teams.push(placeGroup(place));
  }
  const heads = new Map<string, string>();
  const byPlace = new Map<string, string[]>();
  let idx = 0;
  for (const home of romeHouseholds) {
    s.teams.push({
      ...group(home.id, home.name, home.district, "gold", "Household",
        `A Roman ${home.kind} of ${home.members.length} at ${home.address}.`,
        "Household members coordinate salutatio, market runs, water fetching and cena."),
      mapSymbol: "house",
      // Senatorial & priestly domus receive morning salutatio clients before proceeding to the Forum.
      ...(home.kind === "domus" && {
        affordances: [
          { kind: "home", satisfies: ["home"] },
          { kind: "salutatio", satisfies: ["salutatio", "social"], hours: [minuteOf("06:00"), minuteOf("08:15")] },
        ],
      }),
    });
    const built = home.members.map((m) => buildPerson(home, m, idx++));
    s.people.push(...built);
    const head = built[0];
    if (head) {
      heads.set(home.id, head.id);
      for (const other of built.slice(1)) {
        s.relations.push({ id: `tie-${head.id}-${other.id}`, from: head.id, to: other.id, type: "Is family of",
          note: `Members of ${home.name} at ${home.address}.` });
      }
    }
    for (const p of built) {
      const workId = p.teamIds[1];
      if (workId) byPlace.set(workId, [...byPlace.get(workId) ?? [], p.id]);
    }
  }
  for (const [a, b, note] of romeExtendedFamilies) {
    const from = heads.get(a), to = heads.get(b);
    if (from && to) s.relations.push({ id: `family-${from}-${to}`, from, to, type: "Is extended family of", note });
  }
  for (const [placeId, staff] of byPlace) {
    const placeName = romePlace(placeId).name;
    for (let i = 1; i < staff.length; i++) {
      s.relations.push({ id: `work-${staff[i - 1]}-${staff[i]}`, from: staff[i - 1]!, to: staff[i]!,
        type: "Works with", note: `Colleagues at ${placeName}.` });
    }
  }
  const occupied = new Set(s.people.flatMap((p) => p.teamIds));
  for (const district of s.teams.filter((t) => !t.parentId)) {
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id && occupied.has(t.id)));
  }

  // Senate of Rome civic order & ADICO rulebook (Lex Iulia Municipalis, Twelve Tables, Forum weights, aqueduct fountains).
  s.civics = {
    roles: [
      { id: "consul", name: "Consul", rank: 1, reportsTo: null, dress: "government", permissions: ["read", "enact"] },
      { id: "senator", name: "Senator", rank: 2, reportsTo: "consul", dress: "government", permissions: ["read", "enact"] },
      { id: "praetor", name: "Praetor", rank: 2, reportsTo: "consul", dress: "judge", permissions: ["read", "judge"] },
      { id: "aedile", name: "Aedile", rank: 3, reportsTo: "senator", dress: "civilian", permissions: ["read", "enforce"] },
      { id: "vigil", name: "Vigil", rank: 4, reportsTo: "aedile", dress: "police", permissions: ["read", "enforce"] },
      { id: "civis", name: "Citizen", rank: 9, reportsTo: null, dress: "civilian", permissions: ["read"] },
    ],
    government: { name: "Senate of Rome", seat: "rome-curia" },
    rulebook: {
      name: "Laws of the City",
      rules: [
        { id: "no-carts-by-day", title: "Carts off the streets by day", attributes: [], deontic: "must-not",
          aim: "drive a cart through the streets of Rome", conditions: "between sunrise and the tenth hour, except carts for temples and public works",
          orElse: "the cart is seized by the aediles", version: 1 },
        { id: "burials-outside", title: "Burials outside the walls", attributes: [], deontic: "must-not",
          aim: "bury or burn the dead", conditions: "inside the city walls", orElse: "a fine set by the praetor", version: 1 },
        { id: "true-measures", title: "True weights and measures", attributes: ["civis"], deontic: "must",
          aim: "sell by the official weights and measures kept at the Forum", conditions: "in every market of the city",
          orElse: "the false measure is broken and its owner fined", version: 1 },
        { id: "aqueduct-fountains", title: "Public water for the fountains", attributes: [], deontic: "must-not",
          aim: "tap an aqueduct conduit without an imperial grant", conditions: "along the Arcus Neroniani or any street lacus",
          orElse: "confiscation of the pipe and a fine set by the curator aquarum", version: 1 },
      ],
    },
    agenda: [
      { kind: "enact", id: "grain-dole", day: 0, time: "06:16", by: "toga-08", rule: {
        id: "grain-dole", title: "The grain dole", attributes: ["civis"], deontic: "may",
        aim: "collect a monthly ration of grain at the Horrea Portus Tiberini", conditions: "on the first day of each month", orElse: "",
      } },
      { kind: "report", id: "light-scale", day: 0, time: "06:18", by: "curator-07", ruleId: "true-measures",
        subject: "octavia-secunda", note: "A provision stall scale in the Subura weighed light." },
      { kind: "amend", id: "carts-at-night", day: 0, time: "06:19", by: "toga-08", rule: {
        id: "no-carts-by-day", title: "Carts off the streets by day", attributes: [], deontic: "must-not",
        aim: "drive a cart through the streets of Rome",
        conditions: "between sunrise and the tenth hour, except carts for temples, public works and the grain dole",
        orElse: "the cart is seized by the aediles",
      } },
    ],
  };

  s.description = `${s.people.length} residents in ${romeHouseholds.length} households across Imperial Rome (AD 320): Forum Romanum, Imperial Fora, Palatine, Colosseum, Circus Maximus, Capitoline, Subura and the Tiber bridges.`;
  applyBlueprint(s, s, "rome");
  s.population = "population/imperial-rome";
  s.bodyLooks = { mix: [{ look: "people", share: 1 }] };
  return s;
}

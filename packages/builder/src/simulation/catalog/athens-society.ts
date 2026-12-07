// Classical Athens (c. 400 BC) as a world-agnostic society: four real demes/quarters, twenty-four attested
// places, fourteen households (oikoi) and hour-by-hour Athenian routines (dawn fountain house & Pnyx assembly,
// morning Agora market, council & lawcourts, afternoon palaistra & crafts, evening symposia & night watch).
import { applyBlueprint, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Relation, Society, Team, Trip } from "@noopolis/model";
import { athensDistricts, athensPlace, athensPlaces, type AthensPlace } from "./athens-places.ts";
import { athensHouseholds, athensInterests, athensTies, type AthensHousehold, type Resident } from "./athens-residents.ts";

const networkId = "athens-herald";
const polityId = "polis-of-athens";

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function placeGroup(place: AthensPlace): Team {
  return {
    ...group(place.id, place.name, place.district, "coral", "Organization", place.description,
      "Athenians gather here to debate, trade, craft or perform civic and sacred duties."),
    mapSymbol: "office",
    buildingUse: place.use,
    cityDistrict: place.district,
    affordances: structuredClone(place.affordances),
  };
}

function outdoorPlace(place: AthensPlace): OutdoorPlace {
  return { id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) };
}

function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Deme Herald", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18889 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: ["Eponymous Heroes noticeboard"], ...(party && { party }) });

interface Day { person: Person; home: AthensHousehold; spec: Resident }

// Builds historically grounded hour-by-hour trips for each Athenian role.
function routine(day: Day, index: number, symposiumVenue: string): Trip[] {
  const { home, spec: [, kind, , place, mode] } = day;
  const stagger = (index % 5) * 6;
  const move = (from: string, to: string): number => from === to ? 8 : mode === "Horse" ? 10 : 16;

  if (kind === "slave-water") {
    // Dawn, mid-morning market & late-afternoon water-fetching runs to the Southeast Fountain House and Agora.
    return [
      trip("dawn-fountain", home.id, "enneakrounos", 355 + stagger, "Walk", 14),
      trip("water-home", "enneakrounos", home.id, 405 + stagger, "Walk", 14),
      trip("morning-market-errand", home.id, "agora-square", 470 + stagger, "Walk", 14),
      trip("midmorning-fountain", "agora-square", "enneakrounos", 560 + stagger, "Walk", 12),
      trip("midmorning-home", "enneakrounos", home.id, 650 + stagger, "Walk", 14),
      trip("afternoon-fountain", home.id, "enneakrounos", 930 + stagger, "Walk", 14),
      trip("afternoon-home", "enneakrounos", home.id, 975 + stagger, "Walk", 14),
    ];
  }
  if (kind === "woman-oikos") {
    // Citizen women manage the courtyard oikos, stepping out for morning water or sanctuary offerings.
    const shrine = place === "enneakrounos" ? "enneakrounos" : place;
    const outMin = shrine === "enneakrounos" ? 470 + stagger : 558 + stagger;
    return [
      trip("out-errand", home.id, shrine, outMin, "Walk", 15),
      trip("return-oikos", shrine, home.id, outMin + 85, "Walk", 15),
      trip("afternoon-offering", home.id, shrine, 860 + stagger, "Walk", 15),
      trip("afternoon-return", shrine, home.id, 935 + stagger, "Walk", 15),
    ];
  }
  if (kind === "market-woman") {
    // Poorer citizen and metic market-women (kapelides) tend stalls in the morning Agora plethousa.
    return [
      trip("market-out", home.id, "agora-square", 470 + stagger, "Walk", 15),
      trip("stoa-restock", "agora-square", "south-stoa-i", 560 + stagger, "Walk", 12),
      trip("market-peak", "south-stoa-i", "agora-square", 650 + stagger, "Walk", 12),
      trip("market-home", "agora-square", home.id, 810 + stagger, "Walk", 15),
    ];
  }
  if (kind === "archer") {
    // Scythian archers sweep stragglers from Agora to Pnyx, patrol the morning Agora, then hold watch at Dipylon.
    return [
      trip("dawn-sweep", home.id, "agora-square", 365 + stagger, "Walk", 12),
      trip("pnyx-escort", "agora-square", "pnyx", 470 + stagger, "Walk", 14),
      trip("agora-patrol", "pnyx", "agora-square", 560 + stagger, "Walk", 14),
      trip("stoa-round", "agora-square", place, 650 + stagger, "Walk", 15),
      trip("gate-watch", place, "agora-square", 870 + stagger, "Walk", 15),
      trip("quarters-back", "agora-square", home.id, 1260 + stagger, "Walk", 12),
    ];
  }
  if (kind === "magistrate") {
    // Archons, prytaneis and jurors: morning session -> mid-morning Agora/Boule consultation -> Tholos dining -> afternoon -> home.
    const consult = place === "new-bouleuterion" ? "agora-square" : "new-bouleuterion";
    return [
      trip("morning-session", home.id, place, 470 + stagger, mode, move(home.id, place)),
      trip("agora-consult", place, consult, 560 + stagger, "Walk", 14),
      trip("late-morning-session", consult, place, 650 + stagger, "Walk", 14),
      trip("tholos-meal", place, "tholos", 750 + stagger, "Walk", 10),
      trip("afternoon-duty", "tholos", place, 840 + stagger, "Walk", 10),
      trip("home-dusk", place, home.id, 1020 + stagger, mode, move(place, home.id)),
    ];
  }
  if (kind === "priest") {
    // Dawn rites, morning sanctuary/Agora supply errand, late-morning inspection, midday Agora, evening libation.
    const nextShrine = place === "propylaia" ? "parthenon" : "propylaia";
    return [
      trip("dawn-rites", home.id, place, 375 + stagger, "Walk", 16),
      trip("morning-offering-errand", place, "agora-square", 472 + stagger, "Walk", 16),
      trip("return-sanctuary", "agora-square", place, 560 + stagger, "Walk", 16),
      trip("sanctuary-round", place, nextShrine, 650 + stagger, "Walk", 14),
      trip("evening-rites", nextShrine, place, 825 + stagger, "Walk", 14),
      trip("return-home", place, home.id, 1080 + stagger, "Walk", 16),
    ];
  }
  if (kind === "artisan") {
    // Potters, bronzesmiths, marble-workers, mint & metic merchants: morning bench -> Agora supply -> late-morning bench -> afternoon -> home.
    const market = place === "south-stoa-i" || place === "stoa-poikile" ? "agora-square" : "south-stoa-i";
    return [
      trip("workshop-am", home.id, place, 470 + stagger, mode, move(home.id, place)),
      trip("agora-supply", place, market, 560 + stagger, "Walk", 14),
      trip("workshop-late-am", market, place, 650 + stagger, "Walk", 14),
      trip("workshop-pm", place, market, 780 + stagger, "Walk", 14),
      trip("workshop-back", market, place, 855 + stagger, "Walk", 14),
      trip("home-evening", place, home.id, 1110 + stagger, mode, move(place, home.id)),
    ];
  }
  // Citizen men: dawn Pnyx assembly or morning market -> full morning Agora -> late-morning stoa -> afternoon Palaistra -> evening symposium.
  const morningHub = index % 2 === 0 ? "agora-square" : "stoa-zeus";
  const secondStoa = index % 2 === 0 ? "stoa-poikile" : "agora-square";
  const trips: Trip[] = [
    trip("pnyx-dawn", home.id, "pnyx", (index % 2 === 0 ? 380 : 470) + stagger, mode, move(home.id, "pnyx")),
    trip("agora-morning", "pnyx", morningHub, 560 + stagger, "Walk", 15),
    trip("stoa-midday", morningHub, secondStoa, 650 + stagger, "Walk", 14),
    trip("palaistra-pm", secondStoa, "palaistra", 840 + stagger, "Walk", 16),
    trip("home-before-dusk", "palaistra", home.id, 1050 + stagger, mode, move("palaistra", home.id)),
  ];
  if (symposiumVenue !== home.id) {
    trips.push(
      trip("symposium-out", home.id, symposiumVenue, 1140 + (index % 3) * 10, "Walk", 16, "symposium-" + symposiumVenue),
      trip("symposium-home", symposiumVenue, home.id, 1340 + (index % 3) * 10, "Walk", 16, "symposium-" + symposiumVenue),
    );
  }
  return trips;
}

function buildResident(home: AthensHousehold, spec: Resident): Day {
  const [given, kind, role, place, , trait, civicRole] = spec;
  const area = athensDistricts.find((d) => d.id === home.district)?.name ?? home.district;
  const [hobby, goal] = athensInterests[trait] ?? ["walking the Panathenaic Way", "hear the news in the Agora"];
  const site = athensPlace(place);
  const person: Person = {
    id: slug(given + "-" + home.id.replace("oikos-", "")),
    name: given,
    role,
    householdRole: "adult",
    ...(civicRole && { civicRole }),
    teamIds: site.outdoor ? [home.id] : [home.id, place],
    tools: [],
    traits: [trait, kind === "citizen" ? "Citizen" : kind === "archer" ? "Public slave" : "Athenian"],
    story: given + " belongs to the household of " + home.oikos + " at " + home.address + " in " + area +
      " and spends the day at " + site.name + " as " + role.toLowerCase() + ". Known for " + hobby + ".",
    goal: "Today, " + goal + ".",
    instructions: "Share household matters in your oikos room and public affairs in your " + site.name + " room. Distinguish what you witnessed firsthand from Agora rumor.",
    runtime: { name: "picoclaw" },
  };
  return { person, home, spec };
}

function householdTies(days: Day[], oikos: string): Relation[] {
  const head = days[0];
  if (!head) return [];
  return days.slice(1).map((day, i) => ({
    id: "tie-" + head.person.id + "-" + day.person.id,
    from: head.person.id,
    to: day.person.id,
    type: i === 0 && day.spec[1] === "woman-oikos" ? "Is partnered with" : "Is family of",
    note: "Members of the household of " + oikos + ".",
  }));
}

/** Classical Athens (c. 400 BC): four demes/quarters, twenty-four attested places and fourteen oikoi. */
export function athensSociety(): Society {
  const s: Society = {
    id: "athens", name: "Classical Athens (400 BC)", projectType: "society", description: "",
    liveSession: { speed: 60, simSecondsPerTick: 15, startMinute: 420 },
    liveWeather: { mode: "climate", preset: "athens", day: 195 },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: polityId, name: "Polis of Athens" }],
    districts: athensDistricts.map(({ id, name }) => ({ id, name, polityId })),
    prompt: "# Classical Athens (c. 400 BC)\n\nFour quarters of Classical Athens: The Agora, Acropolis & Kydathenaion, " +
      "Pnyx, Areopagus & Melite, and Kerameikos & Dipylon. Citizens gather at dawn on the Pnyx, trade in the morning Agora, " +
      "train at the Palaistra in the afternoon and meet for symposia after dusk, while women and enslaved attendants draw water at Enneakrounos.\n",
  };
  for (const d of athensDistricts)
    s.teams.push(group(d.id, d.name, null, "blue", "Circle", d.description + " Lanes along " + d.streets + ".",
      "Neighbors share wells, shrines, stoas and civic news across this deme."));
  for (const place of athensPlaces) {
    if (place.outdoor) s.outdoorPlaces?.push(outdoorPlace(place));
    else s.teams.push(placeGroup(place));
  }
  const hosts = athensHouseholds.filter((h) => h.symposiumHost).map((h) => h.id);
  const days: Day[] = [];
  for (const home of athensHouseholds) {
    s.teams.push(group(home.id, "Oikos of " + home.oikos, home.district, "gold", "Household",
      "A courtyard oikos of " + home.members.length + " at " + home.address + ".",
      "Household members coordinate daily water-fetching, marketing, crafts and hospitality."));
    const members = home.members.map((spec) => buildResident(home, spec));
    s.relations.push(...householdTies(members, home.oikos));
    days.push(...members);
  }
  days.forEach((day, idx) => {
    const venue = hosts[idx % hosts.length] ?? "oikos-kallias";
    day.person.trips = routine(day, idx, venue);
  });
  s.people = days.map((d) => d.person);
  const heads = new Map(athensHouseholds.map((home) => [home.id, days.find((d) => d.home === home)?.person.id]));
  for (const [a, b, note] of athensTies) {
    const from = heads.get(a), to = heads.get(b);
    if (from && to) s.relations.push({ id: "tie-oikos-" + from + "-" + to, from, to, type: "Trusts", note });
  }
  for (const place of athensPlaces) {
    const staff = days.filter((d) => d.spec[3] === place.id);
    staff.slice(1).forEach((d, i) => {
      const lead = staff[i];
      if (lead) s.relations.push({ id: "work-" + lead.person.id + "-" + d.person.id, from: lead.person.id, to: d.person.id, type: "Works with", note: "At " + place.name + "." });
    });
  }
  for (const district of s.teams.filter((t) => !t.parentId))
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  s.description = s.people.length + " inhabitants in " + athensHouseholds.length +
    " courtyard oikoi across the Agora, Acropolis & Kydathenaion, Pnyx & Melite, and Kerameikos (c. 400 BC).";
  applyBlueprint(s, s, "athens");
  s.population = "population/classical-athens";
  return s;
}

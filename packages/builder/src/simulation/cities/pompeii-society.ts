// Pompeii AD 79 as a world-agnostic society: six excavated regiones, 47 real P-LOD places,
// 32 address-bound households (98 residents), colonial civics, and an authentic Roman day
// and modest night rhythm (salutatio, markets, courts, baths, cena, taverns, watchmen, carters).
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Relation, Society, Team, Trip } from "@noopolis/model";
import { pompeiiDistricts, pompeiiPlace, pompeiiPlaces, type PompeiiPlace } from "./pompeii-places.ts";
import {
  pompeiiExtendedFamilies, pompeiiHouseholds, pompeiiInterests,
  type PompeiiHousehold, type PompeiiResident, type ShiftKind,
} from "./pompeii-residents.ts";

const networkId = "pompeii-programmata";
const polityId = "colonia-cornelia-veneria-pompeianorum";
const channels: Record<string, string> = {
  Walk: "Wall programmata and fountain talk",
  Cart: "Gate toll board and cart ruts",
  Horse: "Forum courier post",
};

const middaySpots: Record<string, string> = {
  "regio-vii": "vii-5-17-thermopolium",
  "regio-viii": "vii-13-24-taberna-sabinus",
  "regio-vi": "vii-2-33-thermopolium",
  "regio-i": "thermopolium-placidus",
  "regio-ii": "thermopolium-placidus",
  "regio-ix": "ix-2-25-caupona-thyrsus",
};
const bathVenues = ["stabian-baths", "forum-baths", "palaestra-grande", "amphitheatre"] as const;
const eveningVenues = [
  "vii-5-17-thermopolium", "vii-9-33-thermopolium", "vii-2-33-thermopolium", "vii-12-15-caupona-paris",
  "vii-1-45-hospitium-sittius", "vii-13-24-taberna-sabinus", "vii-11-11-hospitium",
  "ix-2-25-caupona-thyrsus", "forum-pompeii", "thermopolium-placidus", "caupona-asellina", "vii-12-18-lupanar",
] as const;
const watchCheckpoints = ["forum-pompeii", "vii-5-17-thermopolium", "vii-13-24-taberna-sabinus", "vii-9-33-thermopolium"] as const;
const fountainStops = ["castellum-aquae", "stabian-baths", "forum-baths", "fullonica-stephanus"] as const;
const marketStops = [
  "macellum", "vii-7-29-forum-holitorium", "building-of-eumachia", "vii-5-17-thermopolium",
  "vii-9-33-thermopolium", "vii-2-33-thermopolium", "vii-9-55-fish-taberna", "vii-4-20-wine-taberna", "forum-pompeii",
] as const;
const deliveryStops = [
  "bakery-modestus", "vii-2-20-bakery-priscus", "vii-2-3-bakery-proculus", "vii-12-13-bakery-sabinus",
  "vi-8-21-fullonica-hypsaeus", "vii-4-24-oil-press", "macellum", "stabian-baths",
] as const;
const freightEast = ["foro-boario-vineyard", "palaestra-grande", "thermopolium-placidus", "fullonica-stephanus"] as const;
const freightWest = ["castellum-aquae", "bakery-modestus", "vii-2-20-bakery-priscus", "vii-7-29-forum-holitorium", "macellum"] as const;

const clock = (minute: number): string => {
  const m = ((minute % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const slug = (text: string): string =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function group(id: string, name: string, parentId: string | null, color: string, groupType: string, description: string, dynamics: string): Team {
  return { ...teamFields(id, name, parentId, color), groupType, description, dynamics };
}

function placeGroup(place: PompeiiPlace): Team {
  return {
    ...group(place.id, place.name, place.district, place.use === "temple" ? "green" : "coral", "Organization",
      place.description, "Guild members, magistrates, priests and patrons coordinate the day's work and news."),
    mapSymbol: "office", buildingUse: place.use, cityDistrict: place.district,
    ...(place.mapAt && { mapAt: [place.mapAt[0], place.mapAt[1]] as [number, number] }),
    affordances: structuredClone(place.affordances),
  };
}

function outdoorPlace(place: PompeiiPlace): OutdoorPlace {
  return { id: place.id, name: place.name, kind: "park", district: place.district, affordances: structuredClone(place.affordances) };
}

function districtRooms(district: Team, groups: Team[]): void {
  district.localRoomServers = true;
  district.networks = [{
    id: networkId, name: "Pompeii programmata", provider: "moltnet",
    server: {
      mode: "managed", listen: { bind: "127.0.0.1", port: 18889 },
      auth: { mode: "open", public_read: false }, store: { kind: "memory" },
      human_ingress: false, direct_messages: false,
    },
    rooms: groups.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" })),
  }];
}

const trip = (id: string, from: string, to: string, minute: number, mode: string, minutes: number, party?: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes, channels: [channels[mode] ?? "Wall programmata and fountain talk"], ...(party && { party }) });

const travelMinutes = (mode: string, same: boolean): number => same ? 8 : mode === "Horse" ? 10 : mode === "Cart" ? 18 : 14;

interface Day {
  person: Person;
  stage: PompeiiResident[1];
  home: PompeiiHousehold;
  place: string;
  mode: "Walk" | "Cart" | "Horse";
  shift: [number, number];
  shiftKind: ShiftKind;
}

// Hour-by-hour AD 79 daily and night rhythm (Martial 4.8; CIL IV; Poehler 2017; Tabula Heracleensis).
function routine(day: Day, index: number, modeRank: number, eveningVenue: string | undefined): Trip[] {
  const { person, stage, home, place, mode, shift: [start, end], shiftKind } = day;
  const same = (id: string) => pompeiiPlace(id).district === home.district;
  const stagger = (index % 5) * 6;

  // Municipal night watchmen and lamp-keepers: morning check, midday rest, dusk-to-late-night rounds.
  if (shiftKind === "night-watch") {
    const post1 = watchCheckpoints[index % watchCheckpoints.length] ?? "forum-pompeii";
    const post2 = watchCheckpoints[(index + 1) % watchCheckpoints.length] ?? "vii-9-33-thermopolium";
    return [
      trip("morning-roll", home.id, place, 390 + stagger, "Walk", 10),
      trip("midday-rest", place, home.id, 520 + stagger, "Walk", 10),
      trip("dusk-watch-out", home.id, place, 1120 + stagger, "Walk", 10),
      trip("night-round-1", place, post1, 1220 + stagger, "Walk", 10),
      trip("night-round-2", post1, post2, 1320 + stagger, "Walk", 10),
      trip("watch-return", post2, home.id, 1385 + stagger, "Walk", 10),
    ];
  }

  // Nocturnal grain and flour carters: pre-dawn delivery and post-tenth-hour/night haulage.
  if (shiftKind === "night-carter") {
    const supply = place === "macellum" ? "vii-7-29-forum-holitorium" : "macellum";
    const cStagger = (index % 4) * 5;
    return [
      trip("predawn-cart-out", home.id, place, 275 + cStagger, "Cart", 16),
      trip("predawn-cart-home", place, home.id, 330 + cStagger, "Cart", 16),
      trip("night-cart-out", home.id, supply, 1305 + cStagger, "Cart", 16),
      trip("night-cart-deliver", supply, place, 1338 + cStagger, "Cart", 16),
      trip("night-cart-home", place, home.id, 1385 + cStagger, "Cart", 16),
    ];
  }

  // Evening and night-shift tavern, hospitium, thermopolium and lupanar staff: morning errands, then late shift.
  if (shiftKind === "evening") {
    const market = marketStops[index % marketStops.length] ?? "macellum";
    const trips: Trip[] = [];
    if (market !== place) {
      trips.push(
        trip("morning-supply-out", home.id, market, 465 + stagger, "Walk", 10),
        trip("morning-supply-home", market, home.id, 525 + stagger, "Walk", 10),
      );
    }
    trips.push(
      trip("evening-shift-out", home.id, place, start, "Walk", travelMinutes("Walk", same(place))),
      trip("evening-shift-home", place, home.id, end, "Walk", travelMinutes("Walk", same(place))),
    );
    return trips;
  }

  const trips: Trip[] = [trip("out", home.id, place, start, mode, travelMinutes(mode, same(place)))];
  if (start <= 540 && end >= 760) {
    const roleLow = person.role.toLowerCase();
    const isCart = mode === "Cart", isHorse = mode === "Horse";
    if (isCart || isHorse) {
      const eastPlace = (freightEast as readonly string[]).includes(place) || place === "quadriporticus";
      const farPool = eastPlace ? freightWest : freightEast;
      const runTimes = isCart
        ? [538 + (modeRank % 7) * 5, 598 + (modeRank % 7) * 5, 628 + (modeRank % 7) * 5, 688 + (modeRank % 7) * 4]
        : [539 + (modeRank % 5) * 6, 599 + (modeRank % 5) * 6, 629 + (modeRank % 5) * 6, 689 + (modeRank % 5) * 5];
      const leg = isCart ? 10 : 8;
      const dwell = isCart ? 8 : 6;
      runTimes.forEach((depart, r) => {
        const target = farPool[(modeRank + r) % farPool.length];
        if (!target || target === place || depart + 2 * leg + dwell >= end - 20) return;
        const prevEnd = trips.length > 1 ? minuteOf(trips[trips.length - 1]!.departure) + (trips[trips.length - 1]!.minutes ?? 8) : 0;
        if (depart <= prevEnd + 2) return;
        trips.push(
          trip("freight-" + r + "-out", place, target, depart, mode, leg),
          trip("freight-" + r + "-back", target, place, depart + leg + dwell, mode, leg),
        );
      });
    } else {
      const isWater = roleLow.includes("water") || roleLow.includes("fountain") || roleLow.includes("bath") || roleLow.includes("aqueduct") || roleLow.includes("stoker");
      const isCraft = roleLow.includes("baker") || roleLow.includes("fuller") || roleLow.includes("wool") || roleLow.includes("cloth") || roleLow.includes("miller") || roleLow.includes("oil");
      const pool = isWater ? fountainStops : isCraft ? deliveryStops : marketStops;
      const t1 = pool.find((p, k) => p !== place && (k + modeRank) % pool.length === modeRank % pool.length) ?? pool.find((p) => p !== place);
      const t2 = pool.find((p) => p !== place && p !== t1) ?? t1;
      const leg1 = travelMinutes("Walk", same(t1 ?? place));
      const d1 = 536 + (modeRank % 14) * 4;
      if (t1 && d1 + 2 * leg1 + 12 < end - 20) {
        trips.push(
          trip("morning-errand-1-out", place, t1, d1, "Walk", leg1),
          trip("morning-errand-1-back", t1, place, d1 + leg1 + 12, "Walk", leg1),
        );
      }
      const d2 = 620 + (modeRank % 12) * 4;
      const leg2 = travelMinutes("Walk", same(t2 ?? place));
      const prevEnd = trips.length > 1 ? minuteOf(trips[trips.length - 1]!.departure) + (trips[trips.length - 1]!.minutes ?? 12) : 0;
      if (t2 && d2 > prevEnd + 8 && d2 + 2 * leg2 + 12 < end - 20) {
        trips.push(
          trip("morning-errand-2-out", place, t2, d2, "Walk", leg2),
          trip("morning-errand-2-back", t2, place, d2 + leg2 + 12, "Walk", leg2),
        );
      }
    }
  }
  // Midday prandium at a district thermopolium or taberna.
  const lunch = middaySpots[pompeiiPlace(place).district];
  if (stage === "A" && lunch && lunch !== place && index % 2 === 0 && start <= 600 && end >= 840) {
    trips.push(
      trip("prandium", place, lunch, 740 + (index % 3) * 10, "Walk", 8),
      trip("back-from-prandium", lunch, place, 795 + (index % 3) * 10, "Walk", 8),
    );
  }
  // Afternoon thermae or amphitheatre/palaestra visit directly after morning business.
  const bath = bathVenues[index % bathVenues.length] ?? "stabian-baths";
  if ((stage === "A" || stage === "E") && end <= 960 && place !== bath && index % 3 !== 1) {
    const bathMode = mode === "Cart" ? "Walk" : mode;
    trips.push(
      trip("thermae-out", place, bath, end, bathMode, travelMinutes(bathMode, same(bath))),
      trip("home-after-thermae", bath, home.id, end + 110, bathMode, travelMinutes(bathMode, same(bath))),
    );
  } else {
    trips.push(trip("back", place, home.id, end, mode, travelMinutes(mode, same(place))));
  }
  // Evening cena or late-evening tavern outing for adults home before dusk.
  if (eveningVenue && end <= 990) {
    const latePatron = index % 4 === 0;
    const eveStart = latePatron ? 1230 + (index % 3) * 12 : Math.max(end + 150, 1110 + (index % 4) * 15);
    const stay = latePatron ? 95 : 90;
    trips.push(
      trip("evening-out", home.id, eveningVenue, eveStart, "Walk", travelMinutes("Walk", same(eveningVenue))),
      trip("evening-home", eveningVenue, home.id, eveStart + stay, "Walk", travelMinutes("Walk", same(eveningVenue))),
    );
  }
  return trips;
}

function resident(home: PompeiiHousehold, [given, stage, role, place, mode, trait, shift, shiftKind]: PompeiiResident, index: number): Day {
  const name = given + " " + home.surname;
  const area = pompeiiDistricts.find((d) => d.id === home.district)?.name ?? home.district;
  const [hobby, goal] = pompeiiInterests[trait] ?? ["walking the Forum colonnade", "share news by the corner fountain"];
  const site = pompeiiPlace(place);
  const child = stage === "C";
  const person: Person = {
    id: slug(name), name, role, householdRole: child ? "child" : "adult", teamIds: site.outdoor ? [home.id] : [home.id, place], tools: [],
    traits: mode === "Cart" ? [trait, "Cart driver"] : mode === "Horse" ? [trait, "Horse rider"] : [trait, "Walker"],
    story: name + " lives with the " + home.surname + " household at " + home.address + " in " + area +
      " and serves as " + role.toLowerCase() + " at " + site.name + ". A favorite pastime is " + hobby + ".",
    goal: "Before the next market day (nundinae), " + goal + ".",
    instructions: "Use your household room for domestic matters and your " + site.name +
      " room for guild and civic matters. Distinguish firsthand observation from Forum rumor.",
  };
  const hours: [number, number] = shift ? [minuteOf(shift[0]), minuteOf(shift[1])] : [420 + (index % 4) * 15, 930 + (index % 3) * 20];
  return { person, stage, home, place, mode, shift: hours, shiftKind: shiftKind ?? "day" };
}

function householdTies(days: Day[], surname: string, address: string): Relation[] {
  const note = "Members of the " + surname + " household at " + address + ".";
  const head = days[0];
  if (!head) return [];
  return days.slice(1).map((day, idx) => ({
    id: "tie-" + head.person.id + "-" + day.person.id,
    from: head.person.id,
    to: day.person.id,
    type: idx === 0 && day.stage === "A" ? "Is partnered with" : day.stage === "C" ? "Cares for" : "Is family of",
    note,
  }));
}

/** Pompeii (AD 79): six excavated regiones, 47 real P-LOD places and 32 address-bound households (98 residents). */
export function pompeiiSociety(): Society {
  const s: Society = {
    id: "pompeii", name: "Pompeii (AD 79)", projectType: "society", description: "",
    liveSession: { simSecondsPerTick: 30, startMinute: 375 },
    liveWeather: { mode: "climate", preset: "pompeii", day: 235 },
    teams: [], people: [], relations: [], outdoorPlaces: [],
    polities: [{ id: polityId, name: "Colonia Cornelia Veneria Pompeianorum" }],
    districts: pompeiiDistricts.map(({ id, name }) => ({ id, name, polityId })),
    prompt: "# Pompeii (AD 79)\n\nSix regiones of Pompeii before the autumn eruption of AD 79: Forum and Baths (Regio VII), " +
      "Basilica and Theatres (Regio VIII), Aristocratic Quarter and Castellum Aquae (Regio VI), Via dell'Abbondanza (Regio I), " +
      "Amphitheatre and Vineyards (Regio II), and the Central Crossroads (Regio IX). Follow Roman hours from dawn " +
      "salutatio and fountain water runs through Forum business, afternoon thermae, evening cena and a modest night life of taverns, watchmen and supply carts.\n",
  };
  for (const d of pompeiiDistricts) {
    s.teams.push(group(d.id, d.name, null, "blue", "Circle", d.description + " Streets: " + d.streets + ".",
      "Neighbors meet at corner fountains, stepping-stone crossings and wall programmata."));
  }
  for (const place of pompeiiPlaces) {
    if (place.outdoor) s.outdoorPlaces?.push(outdoorPlace(place));
    else s.teams.push(placeGroup(place));
  }
  const days: Day[] = [];
  for (const home of pompeiiHouseholds) {
    const title = home.title ?? (home.surname + " household");
    const hh: Team = {
      ...group(home.id, title, home.district, "gold", "Household",
        "A Pompeian household of " + home.members.length + " at " + home.address + " (" + home.plodUrn + ").",
        "Family, freedmen and stewards coordinate morning salutatio, water fetching and evening cena."),
      mapSymbol: "house",
      mapAt: [home.mapAt[0], home.mapAt[1]],
    };
    if (home.salutatio) {
      hh.affordances = [
        { kind: "home", satisfies: ["home", "rest", "energy"], hours: [0, 1440] },
        { kind: "salutatio", satisfies: ["salutatio", "social"], hours: [minuteOf("06:00"), minuteOf("08:15")] },
      ];
    }
    s.teams.push(hh);
    const members = home.members.map((member, mIdx) => resident(home, member, days.length + mIdx));
    s.relations.push(...householdTies(members, home.surname, home.address));
    days.push(...members);
  }
  const modeCounts = { Walk: 0, Cart: 0, Horse: 0 };
  pompeiiHouseholds.forEach((home, h) => {
    const members = days.filter((d) => d.home === home);
    const eve = h % 2 === 0 ? eveningVenues[Math.floor(h / 2) % eveningVenues.length] : undefined;
    for (const day of members) {
      const rank = modeCounts[day.mode]++;
      day.person.trips = routine(day, days.indexOf(day), rank, day.stage === "A" ? eve : undefined);
    }
  });
  s.people = days.map((d) => d.person);
  const heads = new Map(pompeiiHouseholds.map((home) => [home.id, days.find((d) => d.home === home)?.person.id]));
  for (const [a, b, note] of pompeiiExtendedFamilies) {
    const from = heads.get(a), to = heads.get(b);
    if (from && to) s.relations.push({ id: "family-" + from + "-" + to, from, to, type: "Is extended family of", note });
  }
  for (const place of pompeiiPlaces) {
    const staff = days.filter((d) => d.place === place.id && d.stage !== "C");
    staff.slice(1).forEach((d, i) => {
      const lead = staff[i];
      if (lead) {
        s.relations.push({
          id: "work-" + lead.person.id + "-" + d.person.id, from: lead.person.id, to: d.person.id,
          type: "Works with", note: "Colleagues at " + place.name + ".",
        });
      }
    });
  }
  for (const district of s.teams.filter((t) => !t.parentId)) {
    districtRooms(district, s.teams.filter((t) => t.parentId === district.id));
  }
  s.description = s.people.length + " residents in " + pompeiiHouseholds.length + " address-bound households across Regiones I, II, VI, VII, VIII and IX " +
    "on the eve of autumn AD 79. Follow decuriones, bakers, fullers, thermopolium keepers, priests, gladiators, watchmen and night carters.";
  applyBlueprint(s, s, "pompeii");
  s.population = "population/pompeii-ad79";
  return s;
}

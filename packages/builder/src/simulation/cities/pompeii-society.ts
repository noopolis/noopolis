// Pompeii AD 79 as a world-agnostic society: six excavated regiones, 47 real P-LOD places,
// 32 address-bound households (98 residents), colonial civics, and an authentic Roman day
// and modest night rhythm (salutatio, markets, courts, baths, cena, taverns, watchmen, carters).
import { applyBlueprint, minuteOf, teamFields } from "@noopolis/model";
import type { OutdoorPlace, Person, Relation, Society, Team } from "@noopolis/model";
import { pompeiiDistricts, pompeiiPlace, pompeiiPlaces, type PompeiiPlace } from "./pompeii-places.ts";
import {
  pompeiiExtendedFamilies, pompeiiHouseholds, pompeiiInterests,
  type PompeiiHousehold, type PompeiiResident,
} from "./pompeii-residents.ts";
import { pompeiiEveningVenues, pompeiiRoutine, type PompeiiDay } from "./pompeii-routines.ts";

const networkId = "pompeii-programmata";
const polityId = "colonia-cornelia-veneria-pompeianorum";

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

function resident(home: PompeiiHousehold, [given, stage, role, place, mode, trait, shift, shiftKind]: PompeiiResident, index: number): PompeiiDay {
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

function householdTies(days: PompeiiDay[], surname: string, address: string): Relation[] {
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
  const days: PompeiiDay[] = [];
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
    const eve = h % 2 === 0 ? pompeiiEveningVenues[Math.floor(h / 2) % pompeiiEveningVenues.length] : undefined;
    for (const day of members) {
      const rank = modeCounts[day.mode]++;
      day.person.trips = pompeiiRoutine(day, rank, day.stage === "A" ? eve : undefined);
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
  s.bodyLooks = { mix: [{ look: "people", share: 1 }] };
  return s;
}

// Real-city neighborhood slices cut from Amsterdam and Berlin: small, self-contained societies for examples,
// skin previews, CLI starters and focused tests. Every district, street, household and place is real.
import { defaultCivicRoles, isHousehold, teamFields, type OutdoorPlace, type Person, type Society, type Team, type Trip } from "@noopolis/model";
import { applyWorldActivities } from "../world/index.ts";
import { amsterdamSociety } from "./amsterdam-society.ts";
import { berlinSociety } from "./berlin-society.ts";

export interface CitySliceOptions {
  id?: string;
  name?: string;
  districts?: readonly string[];
  households?: number;
  layout?: "city" | "metropolis";
  government?: boolean;
  venues?: boolean;
}

const isOrganization = (t: Team): boolean => t.groupType === "Organization";
const placeDistrict = (t: Team): string | undefined => t.cityDistrict ?? t.parentId ?? undefined;

// Picks a deterministic replacement inside the slice when a resident's original destination lies in another district.
function pickFallbackPlace(
  originalId: string,
  homeDistrict: string,
  allTeams: ReadonlyMap<string, Team>,
  allOutdoor: ReadonlySet<string>,
  keptPlaces: readonly Team[],
  keptOutdoor: readonly OutdoorPlace[],
  staffCounts?: ReadonlyMap<string, number>,
): string {
  if (allOutdoor.has(originalId)) {
    const localOutdoor = keptOutdoor.find((p) => p.district === homeDistrict) ?? keptOutdoor[0];
    if (localOutdoor) return localOutdoor.id;
  }
  const orig = allTeams.get(originalId);
  if (orig?.mapSymbol === "school") {
    const school = keptPlaces.find((p) => p.mapSymbol === "school" && placeDistrict(p) === homeDistrict)
      ?? keptPlaces.find((p) => p.mapSymbol === "school");
    if (school) return school.id;
  }
  if (staffCounts) {
    const emptyLocal = keptPlaces.find((p) => placeDistrict(p) === homeDistrict && p.mapSymbol !== "school" && (staffCounts.get(p.id) ?? 0) === 0);
    if (emptyLocal) return emptyLocal.id;
    const emptyAny = keptPlaces.find((p) => p.mapSymbol !== "school" && (staffCounts.get(p.id) ?? 0) === 0);
    if (emptyAny) return emptyAny.id;
  }
  if (orig?.buildingUse) {
    const sameUse = keptPlaces.find((p) => p.buildingUse === orig.buildingUse && placeDistrict(p) === homeDistrict)
      ?? keptPlaces.find((p) => p.buildingUse === orig.buildingUse);
    if (sameUse) return sameUse.id;
  }
  const local = keptPlaces.find((p) => placeDistrict(p) === homeDistrict && p.mapSymbol !== "school")
    ?? keptPlaces.find((p) => placeDistrict(p) === homeDistrict)
    ?? keptPlaces[0];
  if (!local) throw Error("Real-city slice has no workplace to map " + originalId + " to.");
  return local.id;
}

// Rewrites a resident's trips so every stop exists inside the slice and consecutive trips stay chained without self-loops.
function remapTrips(
  trips: readonly Trip[] | undefined,
  homeId: string,
  oldWorkId: string,
  newWorkId: string,
  keptIds: ReadonlySet<string>,
  fallback: (id: string) => string,
): Trip[] {
  if (!trips?.length) return [];
  const mapTarget = (id: string): string => {
    if (id === homeId) return homeId;
    if (id === oldWorkId) return newWorkId;
    return keptIds.has(id) ? id : fallback(id);
  };
  const out: Trip[] = [];
  for (let i = 0; i < trips.length; i++) {
    const cur = trips[i]!;
    const from = mapTarget(cur.from), to = mapTarget(cur.to);
    if (from === to) {
      // Skip degenerate round-trip outing pairs (e.g. lunch mapped onto the workplace itself).
      const next = trips[i + 1];
      if (next && mapTarget(next.from) === to && mapTarget(next.to) === from) i++;
      continue;
    }
    out.push({ ...cur, from, to });
  }
  return out;
}

/** Cuts a self-contained neighborhood slice out of a real city society. */
export function sliceCitySociety(base: Society, options: CitySliceOptions = {}): Society {
  const s = structuredClone(base);
  const allTeams = new Map(s.teams.map((t) => [t.id, t]));
  const allOutdoor = new Set((s.outdoorPlaces ?? []).map((p) => p.id));
  const allHomes = s.teams.filter(isHousehold);

  const requestedDistricts = options.districts?.length ? new Set(options.districts) : undefined;
  let homes = requestedDistricts ? allHomes.filter((h) => h.parentId !== null && requestedDistricts.has(h.parentId)) : allHomes;
  if (options.households !== undefined) {
    if (!Number.isSafeInteger(options.households) || options.households < 1 || options.households > homes.length)
      throw Error("Choose between 1 and " + homes.length + " households.");
    homes = homes.slice(0, options.households);
  }
  const keptHomeIds = new Set(homes.map((h) => h.id));
  const keptDistrictIds = requestedDistricts && options.households === undefined
    ? requestedDistricts
    : new Set(homes.map((h) => h.parentId).filter((id): id is string => !!id));

  const keptDistricts = s.teams.filter((t) => !t.parentId && keptDistrictIds.has(t.id));
  const candidatePlaces = s.teams.filter((t) => isOrganization(t) && !!placeDistrict(t) && keptDistrictIds.has(placeDistrict(t)!));
  const keptOutdoor = (s.outdoorPlaces ?? []).filter((p) => keptDistrictIds.has(p.district));
  const candidatePlaceIds = new Set(candidatePlaces.map((p) => p.id));

  // Assign each kept person's workplace first, preferring unstaffed places in the slice when remapping.
  const rawPeople = s.people.filter((p) => keptHomeIds.has(p.teamIds[0] ?? ""));
  const staffCounts = new Map<string, number>();
  for (const person of rawPeople) {
    const work = person.teamIds[1] ?? "";
    if (candidatePlaceIds.has(work)) staffCounts.set(work, (staffCounts.get(work) ?? 0) + 1);
  }
  const assignedWork = new Map<string, string>();
  for (const person of rawPeople) {
    const homeId = person.teamIds[0] ?? "";
    const homeDistrict = allTeams.get(homeId)?.parentId ?? [...keptDistrictIds][0] ?? "";
    const oldWorkId = person.teamIds[1] ?? "";
    const workId = candidatePlaceIds.has(oldWorkId)
      ? oldWorkId
      : pickFallbackPlace(oldWorkId, homeDistrict, allTeams, allOutdoor, candidatePlaces, keptOutdoor, staffCounts);
    assignedWork.set(person.id, workId);
    if (!candidatePlaceIds.has(oldWorkId)) staffCounts.set(workId, (staffCounts.get(workId) ?? 0) + 1);
  }

  // Drop any organization that still has zero members so Spawnfile never receives an empty team.
  const keptPlaces = candidatePlaces.filter((p) => (staffCounts.get(p.id) ?? 0) > 0);
  const keptIds = new Set([...keptHomeIds, ...keptPlaces.map((p) => p.id), ...keptOutdoor.map((p) => p.id)]);
  const placeName = new Map(keptPlaces.map((p) => [p.id, p.name]));

  const people: Person[] = [];
  for (const person of rawPeople) {
    const homeId = person.teamIds[0] ?? "";
    const homeDistrict = allTeams.get(homeId)?.parentId ?? [...keptDistrictIds][0] ?? "";
    const oldWorkId = person.teamIds[1] ?? "";
    const newWorkId = assignedWork.get(person.id) ?? oldWorkId;
    const fallback = (id: string) => pickFallbackPlace(id, homeDistrict, allTeams, allOutdoor, keptPlaces, keptOutdoor);
    const oldName = allTeams.get(oldWorkId)?.name, newName = placeName.get(newWorkId);
    const instructions = oldName && newName && oldName !== newName
      ? person.instructions.replace(oldName, newName)
      : person.instructions;
    people.push({
      ...person,
      teamIds: newWorkId ? [homeId, newWorkId] : [homeId],
      instructions,
      trips: remapTrips(person.trips, homeId, oldWorkId, newWorkId, keptIds, fallback),
    });
  }

  const keptPeopleIds = new Set(people.map((p) => p.id));
  s.teams = [...keptDistricts, ...keptPlaces, ...homes];
  s.outdoorPlaces = keptOutdoor;
  s.people = people;
  s.relations = s.relations.filter((r) => keptPeopleIds.has(r.from) && keptPeopleIds.has(r.to));
  if (s.districts) s.districts = s.districts.filter((d) => keptDistrictIds.has(d.id));
  for (const district of keptDistricts) {
    const children = s.teams.filter((t) => t.parentId === district.id);
    if (district.networks?.[0]) {
      district.networks[0].rooms = children.map((g) => ({
        id: g.id, members: [g.id], visibility: "private", write_policy: "members",
      }));
    }
  }

  delete s.population;
  if (options.id) s.id = options.id;
  if (options.name) s.name = options.name;
  const districtLabels = keptDistricts.map((d) => d.name).join(" and ");
  s.description = s.people.length + " residents in " + homes.length + (homes.length === 1 ? " household" : " households") +
    " across " + districtLabels + ".";
  s.prompt = "# " + s.name + "\n\nReal neighborhoods: " + districtLabels +
    ". Residents belong to a household and a daytime place. Use the private local rooms for those memberships.\n";

  if (options.layout) {
    delete s.blueprint;
    delete s.liveWeather;
    delete s.behavior;
    s.sceneRenderer = options.layout;
    s.worldLayout = options.layout;
    s.liveSession = { publicTransport: { buses: {}, rail: { mode: "train" } } };
  }
  if (options.venues) {
    // Strip pre-baked outings and outdoor parks so the world-activity plugs plan restaurant meals and mall visits cleanly.
    s.outdoorPlaces = [];
    for (const person of s.people) {
      const out = person.trips?.find((t) => t.id === "out"), back = person.trips?.find((t) => t.id === "back");
      if (out && back) person.trips = [out, back];
    }
    const districts = s.teams.filter((t) => !t.parentId);
    const taken = new Set<string>();
    const staffFor = (districtId: string): Person | undefined => {
      const homeIn = new Set(s.teams.filter((t) => isHousehold(t) && t.parentId === districtId).map((t) => t.id));
      return s.people.find((p) => !taken.has(p.id) && p.householdRole === "adult" && homeIn.has(p.teamIds[0] ?? "") && p.trips?.length === 2)
        ?? s.people.find((p) => !taken.has(p.id) && p.householdRole === "adult" && p.trips?.length === 2);
    };
    const entries: [id: string, name: string, district: string, use: string, role: string][] = districts.map((d) => [
      d.id + "-restaurant", d.name + " Eetcafé", d.id, "restaurant", "Cook",
    ]);
    if (districts[0]) entries.push(["magna-plaza", "Magna Plaza", districts[0].id, "mall", "Shop assistant"]);
    for (const [id, name, districtId, use, role] of entries) {
      const worker = staffFor(districtId);
      const out = worker?.trips?.[0], back = worker?.trips?.[1];
      if (!worker || !out || !back) continue;
      taken.add(worker.id);
      s.teams.push({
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
    return applyWorldActivities(s, { restaurantMeals: true, mallVisits: true });
  }
  return s;
}

/** Seats the Berlin-Mitte District Council in Rotes Rathaus with local police and courthouse staff and a civic agenda. */
export function addBerlinMitteCouncil(project: Society): void {
  const district = project.teams.find((t) => t.id === "alt-berlin") ?? project.teams.find((t) => !t.parentId);
  const districtId = district?.id;
  const hall = project.teams.find((t) => t.id === "rotes-rathaus");
  if (!hall || !districtId) throw Error("Berlin-Mitte council requires Rotes Rathaus in Alt-Berlin.");

  const civicSites = [
    { id: "mitte-police", name: "Polizeiwache Alexanderplatz", use: "police-station", description: "The district police station serving Alt-Berlin and Spandauer Vorstadt." },
    { id: "mitte-court", name: "Amtsgericht Mitte", use: "courthouse", description: "The local courthouse hearing civil and municipal cases in Mitte." },
  ] as const;

  const hallStaff = project.people.find((p) => p.teamIds.includes(hall.id));
  if (!hallStaff) throw Error("Rotes Rathaus has no staff member.");
  const countWork = (workId: string): number => project.people.filter((p) => p.teamIds.includes(workId)).length;
  const eligible = project.people
    .filter((p) => p.id !== hallStaff.id && p.householdRole !== "child" && p.role !== "Teacher")
    .sort((a, b) => countWork(b.teamIds[1] ?? "") - countWork(a.teamIds[1] ?? ""));
  if (eligible.length < civicSites.length) throw Error("Too few working residents to staff Berlin-Mitte civic offices.");

  const assigned: Record<string, string> = {};
  const picked = new Set<string>();
  for (const site of civicSites) {
    const person = eligible.find((p) => !picked.has(p.id) && countWork(p.teamIds[1] ?? "") >= 2)
      ?? eligible.find((p) => !picked.has(p.id));
    if (!person) throw Error("Too few working residents to staff Berlin-Mitte civic offices.");
    picked.add(person.id);
    assigned[site.id] = person.id;
    const team: Team = {
      ...teamFields(site.id, site.name, districtId, "gold"),
      groupType: "Organization",
      description: site.description,
      dynamics: "Staff and visitors meet during opening hours.",
      mapSymbol: "office",
      buildingUse: site.use,
      cityDistrict: districtId,
    };
    project.teams.push(team);
    const oldWork = person.teamIds[1];
    person.teamIds = [person.teamIds[0]!, site.id];
    person.role = site.use === "police-station" ? "Police officer" : "Judge";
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

  const mayor = hallStaff.id, officer = assigned["mitte-police"]!, judge = assigned["mitte-court"]!;
  for (const person of project.people) {
    person.civicRole = person.id === mayor ? "mayor" : person.id === officer ? "police" : person.id === judge ? "judge" : "civilian";
  }
  const subject = project.people.find((p) => p.civicRole === "civilian")?.id;
  project.civics = {
    roles: structuredClone([...defaultCivicRoles]),
    government: { name: "Berlin-Mitte District Council", seat: "rotes-rathaus" },
    rulebook: {
      name: "Berlin-Mitte Civic Code",
      rules: [
        { id: "hinterhof-quiet-hours", title: "Courtyard quiet hours", attributes: [], deontic: "must-not", aim: "play amplified music in a Hinterhof",
          conditions: "between 22:00 and 07:00", orElse: "a warning, then a fine of 30 euros", version: 1 },
        { id: "cycle-lane-clearance", title: "Clear cycle lanes", attributes: [], deontic: "must-not", aim: "park a delivery van on a marked cycle lane",
          conditions: "along Oranienburger Straße or Torstraße", orElse: "a fine of 55 euros and towing", version: 1 },
        { id: "spaeti-terrace-hours", title: "Evening sidewalk seating", attributes: ["civilian"], deontic: "may", aim: "keep outdoor tables on the sidewalk",
          conditions: "until 22:00 while leaving two meters clear for pedestrians", orElse: "", version: 1 },
      ],
    },
    agenda: [
      { kind: "enact", id: "spree-bank-litter", tick: 24, by: mayor, rule: { id: "spree-bank-litter", title: "Clean Spree banks", attributes: [],
        deontic: "must-not", aim: "leave litter along the Spree promenade or in Monbijoupark", conditions: "at any time", orElse: "a fine of 35 euros" } },
      { kind: "report", id: "cycle-lane-report", tick: 48, by: officer, ruleId: "cycle-lane-clearance",
        ...(subject ? { subject } : {}), note: "A van blocked the cycle lane outside Oranienburger Späti." },
    ],
  };
}

/** Small real-city Amsterdam example: Jordaan and De Negen Straatjes (8 households, 25 residents). */
export function amsterdamJordaan(options: CitySliceOptions = {}): Society {
  return sliceCitySociety(amsterdamSociety(), {
    id: "amsterdam-jordaan",
    name: "Jordaan, Amsterdam",
    districts: ["jordaan", "negen-straatjes"],
    ...options,
  });
}

/** Small real-city Berlin example: Alt-Berlin and Spandauer Vorstadt (8 households, 24 residents). */
export function berlinSpandauerVorstadt(options: CitySliceOptions = {}): Society {
  const s = sliceCitySociety(berlinSociety(), {
    id: "berlin-spandauer-vorstadt",
    name: "Spandauer Vorstadt, Berlin",
    districts: ["alt-berlin", "spandauer-vorstadt"],
    ...options,
  });
  if (options.government) addBerlinMitteCouncil(s);
  return s;
}

/** Real Amsterdam households on the generic City or Metropolis street grid, for focused grid-engine tests. */
export function amsterdamGrid(
  households = 20,
  options: Omit<CitySliceOptions, "households"> = {},
): Society {
  const layout = options.layout ?? "city";
  return sliceCitySociety(amsterdamSociety(), {
    id: households === 20 ? "amsterdam-" + layout : "amsterdam-" + layout + "-" + households,
    name: households === 20 ? "Amsterdam" : `Amsterdam (${households} ${households === 1 ? "household" : "households"})`,
    households,
    layout,
    ...options,
  });
}

/** Real Berlin households on the generic Metropolis or City street grid, for focused grid-engine tests. */
export function berlinGrid(
  households = 20,
  options: Omit<CitySliceOptions, "households"> = {},
): Society {
  const layout = options.layout ?? "metropolis";
  return sliceCitySociety(berlinSociety(), {
    id: households === 20 ? "berlin-" + layout : "berlin-" + layout + "-" + households,
    name: households === 20 ? "Berlin" : `Berlin (${households} ${households === 1 ? "household" : "households"})`,
    households,
    layout,
    ...options,
  });
}

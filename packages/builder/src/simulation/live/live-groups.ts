// Resolves named resident travel groups (households sharing trips and colleagues leaving work
// together) into Simfile 0.2 `groups` definitions, shared by both `live-routines.ts` and `live-goals.ts`.
import { isHousehold, type Person, type SimGroup, type Society, type Trip } from "@noopolis/model";

export const PARTY_ROUTES_SYMBOL = Symbol.for("noopolis.partyRoutes");

export interface PlannedGroupTrip extends Trip {
  from: string;
  to: string;
}

export interface ResolvedNamedGroups {
  /** Simfile top-level `groups` entries (every explicit `trip.party` plus safe household/colleague groups). */
  readonly groups: Record<string, SimGroup>;
  /** Actor id -> Simfile group id, for actors belonging to an emitted `groups` entry. */
  readonly groupByActor: ReadonlyMap<string, string>;
  /** Group ids whose members also take solo trips to different places and need `rest_classes` guards. */
  readonly mixedSoloGroups: ReadonlySet<string>;
  /** For followers in an emitted group, aligned departure time & mode per trip index. */
  readonly alignedTrips: ReadonlyMap<string, ReadonlyMap<number, { departure: string; mode: string; party: string }>>;
}

const minutesOf = (time: string): number => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
};

const afterStart = (time: string, startMinute: number): number => (minutesOf(time) - startMinute + 1440) % 1440;

const round2 = (value: number): number => Math.round(value * 100) / 100;

function sanitizeGroupId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return /^[a-z]/.test(cleaned) ? cleaned : "grp-" + (cleaned || "party");
}

function uniqueGroupId(preferred: string, used: Set<string>): string {
  const base = sanitizeGroupId(preferred);
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

interface Interval {
  place: string;
  fromMin: number;
  toMin: number;
  departTo?: string;
  departParty?: string;
}

export function presenceIntervals(
  startPlace: string,
  trips: readonly PlannedGroupTrip[],
  startMinute: number,
  aligned?: ReadonlyMap<number, { departure: string; mode: string; party: string }>,
): Interval[] {
  const out: Interval[] = [];
  let place = startPlace;
  let arrivedMin = 0;
  for (let i = 0; i < trips.length; i++) {
    const trip = trips[i]!;
    const override = aligned?.get(i);
    const depMin = afterStart(override?.departure ?? trip.departure, startMinute);
    const departParty = override?.party ?? trip.party;
    out.push({
      place,
      fromMin: arrivedMin,
      toMin: depMin,
      departTo: trip.to,
      ...(departParty ? { departParty } : {}),
    });
    place = trip.to;
    // Physical street routing can arrive faster than authored `trip.minutes`, so bound arrival at `depMin`.
    arrivedMin = depMin;
  }
  out.push({ place, fromMin: arrivedMin, toMin: 1440 });
  return out;
}

/**
 * Checks that putting `members` into a persistent Simfile `groups` entry will never drag a
 * co-located member onto another member's solo trip to a different destination.
 */
function isSafeSimfileGroup(
  members: readonly Person[],
  plannedByPerson: ReadonlyMap<string, readonly PlannedGroupTrip[]>,
  startPlaceOf: (person: Person) => string,
  startMinute: number,
  alignedByActor: ReadonlyMap<string, ReadonlyMap<number, { departure: string; mode: string; party: string }>>,
): boolean {
  if (members.length < 2) return false;
  const timelines = new Map(
    members.map((person) => [
      person.id,
      presenceIntervals(startPlaceOf(person), plannedByPerson.get(person.id) ?? [], startMinute, alignedByActor.get(person.id)),
    ]),
  );
  for (const mover of members) {
    const moverIntervals = timelines.get(mover.id) ?? [];
    for (const seg of moverIntervals) {
      if (!seg.departTo) continue;
      for (const other of members) {
        if (other.id === mover.id) continue;
        const otherIntervals = timelines.get(other.id) ?? [];
        for (const oSeg of otherIntervals) {
          if (oSeg.place !== seg.place) continue;
          // Other member is present at `seg.place` when `mover` departs.
          const colocated = oSeg.fromMin <= seg.toMin && seg.toMin <= oSeg.toMin;
          if (!colocated) continue;
          const sameDeparture = oSeg.departTo === seg.departTo && Math.abs(oSeg.toMin - seg.toMin) <= 2;
          if (!sameDeparture) return false;
        }
      }
    }
  }
  return true;
}

function chooseLeader(
  members: readonly Person[],
  plannedByPerson?: ReadonlyMap<string, readonly PlannedGroupTrip[]>,
  startMinute = 0,
  preferEarliestDeparture = false,
): Person {
  if (preferEarliestDeparture && plannedByPerson) {
    return [...members].sort((a, b) => {
      const aMin = plannedByPerson.get(a.id)?.[0] ? afterStart(plannedByPerson.get(a.id)![0]!.departure, startMinute) : 1440;
      const bMin = plannedByPerson.get(b.id)?.[0] ? afterStart(plannedByPerson.get(b.id)![0]!.departure, startMinute) : 1440;
      if (aMin !== bMin) return aMin - bMin;
      const adultDiff = Number(b.householdRole === "adult") - Number(a.householdRole === "adult");
      return adultDiff || a.id.localeCompare(b.id);
    })[0]!;
  }
  return members.find((person) => person.householdRole === "adult") ?? members[0]!;
}

/**
 * Discovers named-resident travel groups from `project` in priority order:
 * 1. Explicit `trip.party` groups (when co-located trips do not conflict with solo commutes)
 * 2. Household members sharing the exact same daily destinations and mode within 45 min
 * 3. Colleagues leaving the same workplace together to the same destination within 15 min
 */
export function resolveNamedTravelGroups(
  project: Society,
  plannedByPerson: ReadonlyMap<string, readonly PlannedGroupTrip[]>,
  startMinute: number,
  speedScale = 1,
): ResolvedNamedGroups {
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(people.map((person) => [person.id, person]));
  const teamsById = new Map(project.teams.map((team) => [team.id, team]));
  const startPlaceOf = (person: Person): string =>
    plannedByPerson.get(person.id)?.[0]?.from || person.teamIds[0] || project.rootGroupId || project.id;

  const groups: Record<string, SimGroup> = {};
  const groupByActor = new Map<string, string>();
  const mixedSoloGroups = new Set<string>();
  const alignedTrips = new Map<string, Map<number, { departure: string; mode: string; party: string }>>();
  const usedIds = new Set<string>();
  // Large enough to clear indoor multi-room and stair corridors at departure/arrival without
  // deadlocking exclusive doorway gates, while still pacing street walks together.
  const cohesion = Math.max(24, round2(30 * speedScale));

  const tryRegister = (
    preferredId: string,
    candidates: readonly Person[],
    candidateAlign?: Map<string, Map<number, { departure: string; mode: string; party: string }>>,
    requireSoloSafe = true,
  ): boolean => {
    const free = candidates.filter((person) => !groupByActor.has(person.id));
    if (free.length < 2) return false;
    const alignMap = candidateAlign ?? new Map<string, Map<number, { departure: string; mode: string; party: string }>>();
    const soloSafe = isSafeSimfileGroup(free, plannedByPerson, startPlaceOf, startMinute, alignMap);
    if (requireSoloSafe && !soloSafe) return false;
    const leader = chooseLeader(free, plannedByPerson, startMinute, !soloSafe);
    const ordered = [leader, ...free.filter((person) => person.id !== leader.id)];
    const groupId = uniqueGroupId(preferredId, usedIds);
    // Leader defaults to members[0] and rejoin defaults to "at_destination" in Simfile 0.2.
    groups[groupId] = {
      members: ordered.map((person) => person.id),
      cohesion,
      split: "on_capacity",
    };
    if (!soloSafe) mixedSoloGroups.add(groupId);
    for (const member of ordered) {
      groupByActor.set(member.id, groupId);
      const override = alignMap.get(member.id);
      if (override) alignedTrips.set(member.id, override);
    }
    return true;
  };

  // 1. Explicit `trip.party` groups (households or colleagues who declared a party on routines).
  const byParty = new Map<string, Person[]>();
  for (const person of people) {
    const seen = new Set<string>();
    for (const trip of plannedByPerson.get(person.id) ?? []) {
      if (!trip.party || seen.has(trip.party)) continue;
      seen.add(trip.party);
      const list = byParty.get(trip.party) ?? [];
      list.push(person);
      byParty.set(trip.party, list);
    }
  }
  for (const partyId of [...byParty.keys()].sort()) {
    const members = byParty.get(partyId) ?? [];
    if (members.length >= 2) tryRegister(partyId, members, undefined, false);
  }

  // 2. Households whose members share the exact same daily places and travel mode.
  const byHousehold = new Map<string, Person[]>();
  for (const person of people) {
    if (groupByActor.has(person.id)) continue;
    const homeId = person.teamIds[0];
    const team = homeId ? teamsById.get(homeId) : undefined;
    if (!homeId || !team || !isHousehold(team)) continue;
    const list = byHousehold.get(homeId) ?? [];
    list.push(person);
    byHousehold.set(homeId, list);
  }
  for (const homeId of [...byHousehold.keys()].sort()) {
    const members = byHousehold.get(homeId) ?? [];
    const byRoute = new Map<string, Person[]>();
    for (const person of members) {
      const trips = plannedByPerson.get(person.id) ?? [];
      if (!trips.length) continue;
      const sig = trips.map((t) => `${t.from}>${t.to}:${t.mode.toLowerCase()}`).join("|");
      const list = byRoute.get(sig) ?? [];
      list.push(person);
      byRoute.set(sig, list);
    }
    for (const routeMembers of byRoute.values()) {
      if (routeMembers.length < 2) continue;
      const leader = chooseLeader(routeMembers);
      const leaderTrips = plannedByPerson.get(leader.id) ?? [];
      const compatible = routeMembers.filter((member) => {
        const trips = plannedByPerson.get(member.id) ?? [];
        if (trips.length !== leaderTrips.length) return false;
        return trips.every((trip, i) => {
          const ref = leaderTrips[i]!;
          return Math.abs(afterStart(trip.departure, startMinute) - afterStart(ref.departure, startMinute)) <= 60;
        });
      });
      if (compatible.length < 2) continue;
      const partyTag = sanitizeGroupId(`${homeId}-family`);
      const align = new Map<string, Map<number, { departure: string; mode: string; party: string }>>();
      for (const member of compatible) {
        const map = new Map<number, { departure: string; mode: string; party: string }>();
        leaderTrips.forEach((ref, i) => map.set(i, { departure: ref.departure, mode: ref.mode, party: partyTag }));
        align.set(member.id, map);
      }
      tryRegister(partyTag, compatible, align);
    }
  }

  // 3. Colleagues leaving the same non-household workplace together to the same destination.
  const byWorkRoute = new Map<string, { person: Person; tripIndex: number; trip: PlannedGroupTrip; depMin: number }[]>();
  for (const person of people) {
    if (groupByActor.has(person.id)) continue;
    const trips = plannedByPerson.get(person.id) ?? [];
    trips.forEach((trip, tripIndex) => {
      const originTeam = teamsById.get(trip.from);
      if (!originTeam || isHousehold(originTeam)) return;
      const key = `${trip.from}|${trip.to}|${trip.mode.toLowerCase()}`;
      const list = byWorkRoute.get(key) ?? [];
      list.push({ person, tripIndex, trip, depMin: afterStart(trip.departure, startMinute) });
      byWorkRoute.set(key, list);
    });
  }
  for (const key of [...byWorkRoute.keys()].sort()) {
    const sorted = (byWorkRoute.get(key) ?? [])
      .filter((e) => !groupByActor.has(e.person.id))
      .sort((a, b) => a.depMin - b.depMin || a.person.id.localeCompare(b.person.id));
    for (let i = 0; i < sorted.length; ) {
      const anchor = sorted[i]!;
      const cluster = [anchor];
      let j = i + 1;
      while (j < sorted.length && sorted[j]!.depMin - anchor.depMin <= 15) {
        cluster.push(sorted[j]!);
        j++;
      }
      i = j;
      const uniquePeople = [...new Map(cluster.filter((e) => !groupByActor.has(e.person.id)).map((e) => [e.person.id, e])).values()];
      if (uniquePeople.length < 2) continue;
      const leaderEntry = uniquePeople.find((e) => e.person.householdRole === "adult") ?? uniquePeople[0]!;
      const partyTag = sanitizeGroupId(`${leaderEntry.trip.from}-colleagues`);
      const align = new Map<string, Map<number, { departure: string; mode: string; party: string }>>();
      for (const entry of uniquePeople) {
        const map = new Map<number, { departure: string; mode: string; party: string }>();
        map.set(entry.tripIndex, { departure: leaderEntry.trip.departure, mode: leaderEntry.trip.mode, party: partyTag });
        align.set(entry.person.id, map);
      }
      tryRegister(partyTag, uniquePeople.map((e) => byId.get(e.person.id)!).filter(Boolean), align);
    }
  }

  return { groups, groupByActor, mixedSoloGroups, alignedTrips };
}

import { commonArea, isDelegation, isHousehold, isStationary, sceneKind, nativeWorld, type Person, type Society, type Team, type Trip, isMinor } from "@noopolis/model";
import { createWorldTripModes } from "./world-transport.ts";
import { clock } from "./world-types.ts";

const duration: Record<string, number> = { Walk: 15, Bicycle: 15, Horse: 20, Cart: 25, Boat: 30, Car: 20, Bus: 30, Train: 30, Tram: 25 };
const adultOnly = new Set(["Car", "Horse", "Cart"]);
const trip = (id: string, from: string, to: string, minute: number, mode: string): Trip =>
  ({ id, from, to, departure: clock(minute), mode, minutes: duration[mode] || 15, channels: [] });

// Where a resident without trips goes each day: a commute from home, or a walk to a meeting place.
interface Destination { person: Person; rank: number; from: string; to: string; commute?: true; extra?: string | undefined; session?: number }
interface Plan extends Destination { mode: string; extraMode?: string | undefined }

// Resolve real memberships first. An explicitly authored simulation owns its movement.
function destinations(project: Society, people: Person[]): Destination[] {
  const world = nativeWorld(project);
  if (world?.places || world?.presence || world?.routes) return [];
  // A stationary body or contagion responder stays at its post until dispatched, so it gets no default daily trips.
  const responders = new Set(project.contagion?.responders ?? []);
  const missing = people.filter(person => !person.trips?.length && !isStationary(person) && !responders.has(person.id));
  if (!missing.length || sceneKind(project) === "hierarchy") return [];
  const groups = new Map(project.teams.map(g => [g.id, g]));
  const byPerson = new Map(project.people.map(p => [p.id, p]));
  const offices = new Map<string, Team[]>(), members = new Map<string, number>(), contacts = new Map<string, string[]>();
  const delegates = project.teams.filter(isDelegation);
  // Neighboring delegations alternate hosting and visiting. The last group in
  // an odd-sized circuit gets its own session so its first host is available.
  const sessions = new Map(delegates.map((group, i) => [group.id,
    i && i === delegates.length - 1 && i % 2 === 0 ? 2 : i % 2]));
  function addContact(from: string, to: string) {
    const list = contacts.get(from) ?? [];
    list.push(to);
    contacts.set(from, list);
  }
  function workplace(person: Person): Team[] {
    return (person.teamIds || []).map(id => groups.get(id)).filter((g): g is Team => !!g && !isHousehold(g) &&
      g.groupType !== "Circle" && g.mapSymbol !== "district");
  }
  for (const person of project.people) {
    offices.set(person.id, workplace(person));
    for (const id of person.teamIds || []) members.set(id, (members.get(id) || 0) + 1);
  }
  for (const { from, to } of project.relations || []) if (byPerson.has(from) && byPerson.has(to)) {
    addContact(from, to);
    addContact(to, from);
  }
  const ranked = new Map(project.people.map((p, i) => [p.id, i]));
  const result: Destination[] = [];
  for (const person of missing) {
    const rank = ranked.get(person.id);
    if (rank === undefined) continue;
    const home = person.teamIds.map(id => groups.get(id)).find(g => g && isHousehold(g));
    const work = offices.get(person.id) ?? [];
    const school = (g: Team) => g.mapSymbol === "school" || g.buildingUse === "school" ||
      groups.get(g.parentId ?? "")?.mapSymbol === "school";
    const day = isMinor(person) ? work.find(school) : work[0];
    if (home && day) {
      result.push({ person, rank, from: home.id, to: day.id, commute: true, extra: work.find(g => g !== day)?.id });
      continue;
    }
    // Someone who belongs only to a household stays in: the home routine runs their day room by room, so a walk to
    // their own home's common area would only park them on its sofa.
    if (home) continue;
    const primary = work[0];
    if (!primary) continue;
    const commission = isDelegation(primary) ? project.teams.find(g => g.parentId === primary.id && members.has(g.id)) : undefined;
    const peer = delegates[delegates.indexOf(primary) + 1] || delegates[0];
    let target = commission || work[1] || (isDelegation(primary) && peer !== primary ? peer : undefined);
    if (!target) for (const id of contacts.get(person.id) || []) {
      target = offices.get(id)?.find(g => g.id !== primary.id);
      if (target) break;
    }
    const to = target?.id || ((members.get(primary.id) ?? 0) > 1 ? commonArea(primary.id) : undefined);
    if (to) {
      const parentSession = primary.parentId === null ? undefined : sessions.get(primary.parentId);
      const session = sessions.get(primary.id) ?? (parentSession !== undefined ? (parentSession + 1) % 3 : 0);
      result.push({ person, rank, from: primary.id, to, session });
    }
  }
  return result;
}

function* reachable(project: Society, people: Person[]): Generator<Plan> {
  let modes: ReturnType<typeof createWorldTripModes> | undefined;
  for (const plan of destinations(project, people)) {
    if (!plan.commute) { yield { ...plan, mode: "Walk" }; continue; }
    modes ||= createWorldTripModes(project);
    // Children never drive or ride alone; they walk, cycle or take public transport.
    const allowed = modes(plan.from, plan.to, plan.person.id)
      .filter(mode => !isMinor(plan.person) || !adultOnly.has(mode));
    const mode = allowed[plan.rank % allowed.length];
    if (mode === undefined) continue;
    const extra = plan.extra && !isMinor(plan.person) ? modes(plan.to, plan.extra, plan.person.id) : [];
    yield { ...plan, mode, extraMode: extra.includes("Cart") ? "Cart" : extra[0] };
  }
}

export function routineCandidates(project: Society, people: Person[] = project.people): Person[] {
  return Array.from(reachable(project, people), plan => plan.person);
}

// Only newly populated agents and an explicit author action call this helper.
// The trips become ordinary editable design data and use the normal export path.
export function applyDailyRoutines(project: Society, people: Person[] = project.people): number {
  let added = 0;
  for (const { person, rank, from, to, commute, extra, extraMode, mode, session = 0 } of reachable(project, people)) {
    const departure = (commute ? 450 : 540 + 80 * session) + (rank % 6) * 5;
    const back = commute ? (isMinor(person) ? 930 : 1020) + (rank % 4) * 5 : departure + 50;
    person.trips = [trip("out", from, to, departure, mode)];
    if (extraMode && extra) person.trips.push(trip("visit", to, extra, 690, extraMode), trip("return-to-work", extra, to, 825, extraMode));
    person.trips.push(trip("back", to, from, back, mode));
    added++;
  }
  return added;
}

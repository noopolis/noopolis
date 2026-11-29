import { commonArea } from "./routine-places.js";
import { isDelegation, isHousehold, sceneKind } from "./scene-kind.js";
import { nativeWorld } from "./public-transport.js";
import { createWorldTripModes } from "./world-transport.js";

const duration = { Walk: 15, Bicycle: 15, Horse: 20, Cart: 25, Boat: 30, Car: 20, Bus: 30, Train: 30, Tram: 25 };
const clock = minute => String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
const adultOnly = new Set(["Car", "Horse", "Cart"]);
const trip = (id, from, to, minute, mode) => ({ id, from, to, departure: clock(minute), mode, minutes: duration[mode] || 15, channels: [] });

// Resolve real memberships first. An explicitly authored simulation owns its movement.
function destinations(project, people) {
  const world = nativeWorld(project);
  if (world?.places || world?.presence || world?.routes) return [];
  const missing = people.filter(person => !person.trips?.length);
  if (!missing.length || sceneKind(project) === "hierarchy") return [];
  const groups = new Map(project.teams.map(g => [g.id, g]));
  const byPerson = new Map(project.people.map(p => [p.id, p]));
  const offices = new Map(), members = new Map(), contacts = new Map();
  const delegates = project.teams.filter(isDelegation);
  // Neighboring delegations alternate hosting and visiting. The last group in
  // an odd-sized circuit gets its own session so its first host is available.
  const sessions = new Map(delegates.map((group, i) => [group.id,
    i && i === delegates.length - 1 && i % 2 === 0 ? 2 : i % 2]));
  function addContact(from, to) {
    if (!contacts.has(from)) contacts.set(from, []);
    contacts.get(from).push(to);
  }
  function workplace(person) {
    return (person.teamIds || []).map(id => groups.get(id)).filter(g => g && !isHousehold(g) &&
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
  const result = [];
  for (const person of missing) {
    const rank = ranked.get(person.id);
    if (rank === undefined) continue;
    const home = person.teamIds.map(id => groups.get(id)).find(g => g && isHousehold(g));
    const work = offices.get(person.id);
    const school = g => g.mapSymbol === "school" || g.buildingUse === "school" ||
      groups.get(g.parentId)?.mapSymbol === "school";
    const day = person.householdRole === "child" ? work.find(school) : work[0];
    if (home && day) {
      result.push({ person, rank, from: home.id, to: day.id, commute: true, extra: work.find(g => g !== day)?.id });
      continue;
    }
    const primary = home || work[0];
    if (!primary) continue;
    let target;
    if (!home) {
      const commission = isDelegation(primary) && project.teams.find(g => g.parentId === primary.id && members.has(g.id));
      const peer = delegates[delegates.indexOf(primary) + 1] || delegates[0];
      target = commission || work[1] || (isDelegation(primary) && peer !== primary && peer);
      if (!target) for (const id of contacts.get(person.id) || []) {
        target = offices.get(id)?.find(g => g.id !== primary.id);
        if (target) break;
      }
    }
    const to = target?.id || (members.get(primary.id) > 1 && commonArea(primary.id));
    if (to) {
      const session = sessions.get(primary.id) ?? (sessions.has(primary.parentId) ? (sessions.get(primary.parentId) + 1) % 3 : 0);
      result.push({ person, rank, from: primary.id, to, session });
    }
  }
  return result;
}

function* reachable(project, people) {
  let modes;
  for (const plan of destinations(project, people)) {
    if (!plan.commute) { yield { ...plan, mode: "Walk" }; continue; }
    modes ||= createWorldTripModes(project);
    // Children never drive or ride alone; they walk, cycle or take public transport.
    const allowed = modes(plan.from, plan.to, plan.person.id)
      .filter(mode => plan.person.householdRole !== "child" || !adultOnly.has(mode));
    if (!allowed.length) continue;
    const extra = plan.extra && plan.person.householdRole !== "child" ? modes(plan.to, plan.extra, plan.person.id) : [];
    yield { ...plan, mode: allowed[plan.rank % allowed.length], extraMode: extra.includes("Cart") ? "Cart" : extra[0] };
  }
}

export function routineCandidates(project, people = project.people) {
  return Array.from(reachable(project, people), plan => plan.person);
}

// Only newly populated agents and an explicit author action call this helper.
// The trips become ordinary editable design data and use the normal export path.
export function applyDailyRoutines(project, people = project.people) {
  let added = 0;
  for (const { person, rank, from, to, commute, extra, extraMode, mode, session } of reachable(project, people)) {
    const departure = (commute ? 450 : 540 + 80 * session) + (rank % 6) * 5;
    const back = commute ? (person.householdRole === "child" ? 930 : 1020) + (rank % 4) * 5 : departure + 50;
    person.trips = [trip("out", from, to, departure, mode)];
    if (extraMode) person.trips.push(trip("visit", to, extra, 690, extraMode), trip("return-to-work", extra, to, 825, extraMode));
    person.trips.push(trip("back", to, from, back, mode));
    added++;
  }
  return added;
}

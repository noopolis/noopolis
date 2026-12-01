// Edits the project outline makes to the society in place: removing a whole organization, renaming a node and
// restoring a snapshot for undo. Each leaves no reference to something that is gone.
import { descendants, entity, isPerson } from "./model-schema.ts";
import { repairLeads } from "./model.ts";
import { tripPlace, type TripSite } from "./project-config.ts";
import { commonAreaGroup, tripSites } from "./routine-places.ts";
import { pruneCivics } from "../civics/civic-edits.ts";
import type { Person, Society, Team, Trip } from "./schema.ts";

export const isOrganization = (team: Team): boolean => team.groupType === "Organization";

// What removing an organization does, worked out before anything changes so the editor can say it first.
export interface OrganizationRemoval {
  organization: Team;
  // The organization and every group inside it.
  teams: string[];
  // Members who belong to nothing outside it; they leave with it.
  removedPeople: string[];
  // Members who also belong elsewhere (residents working there): they stay and lose this membership.
  keptPeople: string[];
  // Trips of everyone who stays (staff and visitors such as parents on the school run) that start or end at one of
  // its places; they are dropped.
  droppedTrips: number;
  // Parks and other outdoor places it held, which move to its parent.
  movedPlaces: number;
  summary: string;
}

const plural = (n: number, word: string): string => n + " " + word + (n === 1 ? "" : "s");

// The group a trip label lands in: a group itself or a group's shared room.
function tripGroup(s: Society, sites: TripSite[], person: Person, label: string): string | null {
  const id = tripPlace(label, person, sites);
  if (id === null) return null;
  const site = sites.find((candidate) => candidate.id === id);
  return commonAreaGroup(site?.anchor) ?? id;
}

const touches = (s: Society, sites: TripSite[], person: Person, trip: Trip, places: ReadonlySet<string>): boolean =>
  [trip.from, trip.to].some((label) => places.has(tripGroup(s, sites, person, label) ?? ""));

function organizationOf(s: Society, id: string): Team {
  const team = s.teams.find((candidate) => candidate.id === id);
  if (!team || !isOrganization(team)) throw Error("Choose an organization to remove.");
  if (team.id === s.rootGroupId) throw Error("The project root must stay on its canvas.");
  if (s.worldFiles?.["Simfile"] !== undefined)
    throw Error("This world has its own Simfile. Edit it to remove " + team.name + " from the simulation.");
  return team;
}

export function organizationRemoval(s: Society, id: string): OrganizationRemoval {
  const organization = organizationOf(s, id), inside = descendants(s, id), sites = tripSites(s);
  const members = s.people.filter((p) => p.teamIds.some((team) => inside.has(team)));
  const removedPeople = members.filter((p) => p.teamIds.every((team) => inside.has(team))).map((p) => p.id);
  const kept = members.filter((p) => !removedPeople.includes(p.id));
  const droppedTrips = s.people.filter((p) => !removedPeople.includes(p.id))
    .reduce((sum, p) => sum + (p.trips ?? []).filter((trip) => touches(s, sites, p, trip, inside)).length, 0);
  const movedPlaces = (s.outdoorPlaces ?? []).filter((place) => inside.has(place.district)).length;
  const subteams = inside.size - 1;
  const one = (n: number, single: string, many: string): string => n === 1 ? single : n + " " + many;
  const summary = [
    "Removes " + organization.name + (subteams ? " and " + one(subteams, "the team", "teams") + " inside it" : "") + " from the simulation.",
    removedPeople.length ? one(removedPeople.length, "1 agent who belongs only to it leaves", "agents who belong only to it leave") +
      " with it." : "",
    kept.length ? one(kept.length, "1 resident who works there keeps their home and loses", "residents who work there keep their homes and lose") +
      " this workplace." : "",
    droppedTrips ? plural(droppedTrips, "trip") + " to or from it " + (droppedTrips === 1 ? "is" : "are") + " dropped from routines." : "",
    movedPlaces ? one(movedPlaces, "1 outdoor place it held moves", "outdoor places it held move") + " to its parent." : "",
  ].filter(Boolean).join(" ");
  return { organization, teams: [...inside], removedPeople, keptPeople: kept.map((p) => p.id), droppedTrips, movedPlaces, summary };
}

// Removes an organization, its groups and the members who belong only to it. Members who belong elsewhere stay
// and lose the membership; everyone who stays loses their trips to it; relations, leads, rooms and anchors that named what is gone go too.
export function removeOrganization(s: Society, id: string): OrganizationRemoval {
  const plan = organizationRemoval(s, id), sites = tripSites(s);
  const teams = new Set(plan.teams), people = new Set(plan.removedPeople), gone = new Set([...teams, ...people]);
  const parent = plan.organization.parentId || s.id;
  for (const p of s.people) {
    if (people.has(p.id)) continue;
    if (p.trips?.some((trip) => touches(s, sites, p, trip, teams))) p.trips = p.trips.filter((trip) => !touches(s, sites, p, trip, teams));
    if (!p.teamIds.some((team) => teams.has(team))) continue;
    p.teamIds = p.teamIds.filter((team) => !teams.has(team));
    if (p.toolContext && teams.has(p.toolContext)) p.toolContext = "@none";
  }
  s.people = s.people.filter((p) => !people.has(p.id));
  s.teams = s.teams.filter((t) => !teams.has(t.id));
  for (const t of s.teams) if (t.cityDistrict && teams.has(t.cityDistrict)) delete t.cityDistrict;
  for (const place of s.outdoorPlaces ?? []) if (teams.has(place.district)) place.district = parent;
  s.relations = s.relations.filter((r) => !gone.has(r.from) && !gone.has(r.to));
  for (const node of [s, ...s.teams, ...s.people]) for (const network of node.networks ?? []) {
    for (const room of network.rooms ?? []) if (room.members) room.members = room.members.filter((m) => !gone.has(m));
    for (const token of network.server?.auth?.tokens ?? []) if (token.agents) token.agents = token.agents.filter((a) => !gone.has(a));
  }
  const anchors = s.liveSession?.anchors;
  if (anchors) for (const [key, value] of Object.entries(anchors)) if (gone.has(key) || gone.has(value)) delete anchors[key];
  pruneCivics(s, teams, people);
  repairLeads(s);
  return plan;
}

// Renames a society, group or agent. A group's trips that name it by its old name follow it, and a name another
// trip place already has is refused, so no trip changes where it goes.
export function renameNode(s: Society, id: string, name: string): void {
  const next = name.trim().replace(/\s+/g, " ");
  if (!next) throw Error("Give it a name.");
  if (next.length > 120) throw Error("Keep the name under 120 characters.");
  const node = entity(s, id);
  if (!node) throw Error("Choose something to rename.");
  if (node === s || isPerson(node)) {
    node.name = next;
    return;
  }
  const sites = tripSites(s), same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (sites.some((site) => site.id !== id && same(site.name, next))) throw Error("Another place is already called " + next + ".");
  const previous = node.name;
  for (const p of s.people) for (const trip of p.trips ?? []) {
    if (same(trip.from, previous) && tripPlace(trip.from, p, sites) === id) trip.from = next;
    if (same(trip.to, previous) && tripPlace(trip.to, p, sites) === id) trip.to = next;
  }
  node.name = next;
}

// Puts a snapshot back into the same society object, so everything holding it sees the restored project.
export function restoreSociety(target: Society, snapshot: Society): void {
  for (const key of Object.keys(target)) Reflect.deleteProperty(target, key);
  Object.assign(target, structuredClone(snapshot));
}

// References to something that is not in the society: memberships, parents, relations, leads, districts and
// trip places. Empty for a consistent project.
export function danglingReferences(s: Society): string[] {
  const teams = new Set(s.teams.map((t) => t.id)), nodes = new Set([s.id, ...teams, ...s.people.map((p) => p.id)]);
  const sites = tripSites(s), found: string[] = [];
  for (const t of s.teams) {
    if (t.parentId && !teams.has(t.parentId)) found.push(t.id + " parent " + t.parentId);
    if (t.leadId && !nodes.has(t.leadId)) found.push(t.id + " lead " + t.leadId);
    if (t.cityDistrict && !teams.has(t.cityDistrict)) found.push(t.id + " district " + t.cityDistrict);
  }
  for (const p of s.people) {
    for (const team of p.teamIds) if (!teams.has(team)) found.push(p.id + " member of " + team);
    for (const trip of p.trips ?? []) for (const label of [trip.from, trip.to])
      if (tripPlace(label, p, sites) === null) found.push(p.id + " trip " + trip.id + " to " + label);
  }
  for (const r of s.relations) if (!nodes.has(r.from) || !nodes.has(r.to)) found.push("relation " + r.id);
  for (const place of s.outdoorPlaces ?? []) if (!nodes.has(place.district)) found.push(place.id + " district " + place.district);
  return found;
}

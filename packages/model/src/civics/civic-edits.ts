// Editing a project's civic order from the editor: a new order to start from, ids for new roles, rules and agenda
// items, and saving an edited order with its role holders only when the whole project still validates.
import type { Society } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import { characterRoleIds } from "../skins/character-dressing.ts";
import { lawHistory, roleOf } from "./civics-rules.ts";
import { defaultCivicRoles, governmentPlaceKinds, startingRoles, type Civics, type LawChange } from "./civics-schema.ts";

/** The order a project starts from: its starting roles, a government in its first city hall, an empty rulebook. */
export function startingCivics(project: Pick<Society, "name" | "teams"> & Partial<Pick<Society, "projectType">>): Civics {
  const hall = project.teams.find((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  return {
    roles: structuredClone([...startingRoles(project)]),
    ...(hall ? { government: { name: project.name.trim() + " Council", seat: hall.id } } : {}),
    rulebook: { name: project.name.trim() + " Civic Code", rules: [] },
    agenda: [],
  };
}

/** A civic id from a name, made unique among the taken ids: "Night Watch" becomes night-watch, then night-watch-2. */
export function civicIdFrom(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = (name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/gu, "-").replace(/^[-0-9]+|-+$/gu, "") || "item").slice(0, 40)
    .replace(/-+$/u, "");
  let id = base;
  for (let n = 2; used.has(id); n++) id = base + "-" + n;
  return id;
}

/** Drops the roles agents brought from another world that this project's catalog does not hold. */
export function fitCivicRoles(project: Pick<Society, "people" | "civics">): void {
  for (const person of project.people)
    if (person.civicRole !== undefined && !roleOf(project, person) && !(characterRoleIds as readonly string[]).includes(person.civicRole))
      delete person.civicRole;
}

/**
 * After groups and agents leave a project: the government leaves with its seat, and the agenda keeps only the
 * items whose agent is still here and that still play in order (a repeal of a rule nobody enacts any more goes).
 */
export function pruneCivics(project: Pick<Society, "civics">, teams: ReadonlySet<string>, people: ReadonlySet<string>): void {
  const civics = project.civics;
  if (!civics) return;
  if (civics.government && teams.has(civics.government.seat)) delete civics.government;
  const kept: LawChange[] = [];
  for (const change of civics.agenda) {
    if (people.has(change.by)) continue;
    const next = structuredClone(change);
    if (next.kind === "report" && next.subject !== undefined && people.has(next.subject)) delete next.subject;
    try {
      lawHistory({ ...civics, agenda: [...kept, next] });
      kept.push(next);
    } catch { /* depended on a change that left */ }
  }
  civics.agenda = kept;
  if (civics.policing) {
    civics.policing.cameras = civics.policing.cameras.filter((camera) => !teams.has(camera.place));
    const cameraIds = new Set(civics.policing.cameras.map((camera) => camera.id));
    civics.policing.assignments = civics.policing.assignments
      .filter((assignment) => !people.has(assignment.officer))
      .map((assignment) => ({ ...assignment, cameraIds: assignment.cameraIds.filter((id) => cameraIds.has(id)) }));
    if (civics.policing.station !== undefined && teams.has(civics.policing.station)) delete civics.policing.station;
    if (civics.policing.incidentRules) {
      civics.policing.incidentRules = civics.policing.incidentRules.map((binding) =>
        binding.places ? { ...binding, places: binding.places.filter((place) => !teams.has(place)) } : binding);
    }
  }
}

/**
 * Saves an edited civic order (or none) and the role each agent holds. The project changes only when the result
 * validates; otherwise the error says what to fix.
 */
export function saveCivics(project: Society, civics: Civics | undefined, roles?: Readonly<Record<string, string | undefined>>): void {
  const next = structuredClone(project);
  if (civics) next.civics = structuredClone(civics);
  else delete next.civics;
  if (roles)
    for (const person of next.people) {
      const role = roles[person.id];
      if (role) person.civicRole = role;
      else delete person.civicRole;
    }
  validateSociety(next);
  if (next.civics) project.civics = next.civics;
  else delete project.civics;
  for (const [index, person] of next.people.entries()) {
    const target = project.people[index];
    if (!target) continue;
    if (person.civicRole) target.civicRole = person.civicRole;
    else delete target.civicRole;
  }
}

/** Who governs: the town hall the government meets in, its mayor and its council, all chosen from the project. */
export interface Seating { seat: string; name?: string | undefined; mayor?: string | undefined; council: readonly string[] }

const MAYOR = "mayor", COUNCIL = "legislator";

/**
 * Seats a government: it meets in `seat` (a city hall), the mayor and the council hold their roles there and work
 * there, so the canvas shows them inside the hall. Someone with no routine of their own gets a working day at the
 * hall. Whoever held the mayor's or a council seat before and is not named loses it, and the changes they had
 * scheduled pass to the new mayor. Validates before it changes.
 */
export function seatGovernment(project: Society, seating: Seating): void {
  const next = structuredClone(project);
  const civics = next.civics ?? startingCivics(next);
  for (const role of defaultCivicRoles.filter((role) => role.id === MAYOR || role.id === COUNCIL))
    if (!civics.roles.some((held) => held.id === role.id)) civics.roles.push(structuredClone(role));
  const hall = next.teams.find((team) => team.id === seating.seat);
  if (!hall) throw Error("Choose the town hall the government meets in.");
  civics.government = { name: seating.name?.trim() || civics.government?.name || next.name.trim() + " Council", seat: hall.id };
  next.civics = civics;
  const seated = new Map<string, string>([...seating.council.map((id) => [id, COUNCIL] as const), ...(seating.mayor ? [[seating.mayor, MAYOR] as const] : [])]);
  const successor = seating.mayor ?? seating.council[0];
  for (const person of next.people) {
    const role = seated.get(person.id);
    if (!role) {
      if (person.civicRole !== MAYOR && person.civicRole !== COUNCIL) continue;
      delete person.civicRole;
      // The changes someone who steps down had scheduled pass to whoever now leads.
      if (successor) for (const change of civics.agenda) if (change.by === person.id && change.kind !== "report") change.by = successor;
      continue;
    }
    person.civicRole = role;
    if (!person.teamIds.includes(hall.id)) person.teamIds.push(hall.id);
    const home = next.teams.find((team) => team.groupType === "Household" && person.teamIds.includes(team.id));
    if (home && !person.trips?.length) person.trips = [
      { id: "to-hall", from: home.id, to: hall.id, departure: "09:00", minutes: 15, mode: "Walk", channels: [] },
      { id: "from-hall", from: hall.id, to: home.id, departure: "17:00", minutes: 15, mode: "Walk", channels: [] },
    ];
  }
  validateSociety(next);
  Object.assign(project, { civics: next.civics, people: next.people });
}

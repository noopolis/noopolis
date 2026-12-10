// Editing a project's civic order from the editor: a new order to start from, ids for new roles, rules and agenda
// items, and saving an edited order with its role holders only when the whole project still validates.
import type { Society } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import { characterRoleIds } from "../skins/character-dressing.ts";
import { lawHistory, roleOf } from "./civics-rules.ts";
import { governmentPlaceKinds, startingRoles, type Civics, type LawChange } from "./civics-schema.ts";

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

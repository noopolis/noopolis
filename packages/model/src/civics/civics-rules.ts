// Reading and checking a project's civic order: the role catalog in effect, who holds which role and may do
// what, the readable sentence of a rule, and the law history the agenda plays from the opening rulebook.
import { characterRoleIds, type CharacterRole } from "../skins/character-dressing.ts";
import { jobOf } from "../project/person-role.ts";
import type { Person, Society } from "../project/schema.ts";
import {
  civicsSchema, governmentPlaceKinds, policeStationPlaceKinds, startingRoles, type CivicPermission, type CivicRole, type CivicRule,
  type Civics, type LawChange, type RuleText,
} from "./civics-schema.ts";
import { lawMinute, lawWhen } from "./civics-effects.ts";

type CivicProject = Pick<Society, "teams" | "people" | "civics"> & Partial<Pick<Society, "outdoorPlaces">>;

/** The role catalog in effect: the project's own, or the default one. */
export const civicRoles = (project: Pick<Society, "civics"> & Partial<Pick<Society, "projectType">>): readonly CivicRole[] =>
  project.civics?.roles ?? startingRoles(project);

const isCharacterRole = (id: string | undefined): id is CharacterRole =>
  id !== undefined && (characterRoleIds as readonly string[]).includes(id);

/** The catalog role a person holds, if any. */
export function roleOf(project: Pick<Society, "civics"> & Partial<Pick<Society, "projectType">>, person: Pick<Person, "civicRole">): CivicRole | undefined {
  return person.civicRole === undefined ? undefined : civicRoles(project).find((role) => role.id === person.civicRole);
}

/** What a person does, as their card and profile show it: their job and the catalog role they hold, if any. */
export function titleOf(project: Pick<Society, "civics" | "projectType">, person: Pick<Person, "civicRole" | "role">): string {
  const job = person.role?.trim() ?? "";
  const role = roleOf(project, person)?.name ?? "";
  return [job, role.toLowerCase() === job.toLowerCase() ? "" : role].filter(Boolean).join(" · ");
}

/** `titleOf` with the job a person reads as: a stand-in role gives way to what their age and work name them. */
export const personTitle = (project: Society, person: Person): string => titleOf(project, { ...person, role: jobOf(project, person) });

/** How a skin dresses a person: its role's dress, or a costume id saved before roles had a catalog. */
export function dressOf(project: Pick<Society, "civics">, person: Pick<Person, "civicRole">): CharacterRole | undefined {
  return roleOf(project, person)?.dress ?? (isCharacterRole(person.civicRole) ? person.civicRole : undefined);
}

export function mayAct(project: Pick<Society, "civics">, person: Pick<Person, "civicRole">, permission: CivicPermission): boolean {
  return roleOf(project, person)?.permissions.includes(permission) ?? false;
}

/** The people holding each permission, highest rank first, then by id. */
export function holders(project: CivicProject, permission: CivicPermission): Person[] {
  const rank = (p: Person) => roleOf(project, p)?.rank ?? 100;
  return project.people.filter((p) => mayAct(project, p, permission)).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}

const deonticWords = { must: "must", may: "may", "must-not": "must not" } as const;

/** The rule as one sentence: "Senators must not ... in the Forum, or else ...". */
export function ruleSentence(rule: RuleText, roles: readonly CivicRole[]): string {
  const names = rule.attributes.map((id) => roles.find((role) => role.id === id)?.name ?? id);
  const who = names.length ? names.join(", ").replace(/, ([^,]*)$/u, " and $1") : "Everyone";
  const aim = rule.aim.replace(/[.\s]+$/u, "");
  const when = rule.conditions.replace(/[.\s]+$/u, "");
  const sanction = rule.orElse.replace(/[.\s]+$/u, "");
  return who + " " + deonticWords[rule.deontic] + " " + aim + (when ? " " + when : "") + (sanction ? ", or else " + sanction : "") + ".";
}

// One played agenda item: the change, the rule text it leaves in force (none after a repeal) and the version.
export interface LawEvent {
  change: LawChange;
  // The rule's version after the change: 0 once repealed. A report names the version it was filed under.
  version: number;
  rule: CivicRule | undefined;
}

const agendaOrder = (agenda: readonly LawChange[]): LawChange[] =>
  agenda.map((change, index) => ({ change, index })).sort((a, b) => lawMinute(a.change) - lawMinute(b.change) || a.index - b.index).map(({ change }) => change);

/** Plays the agenda over the opening rulebook in time order. Throws on a change the code at that moment refuses. */
export function lawHistory(civics: Civics): LawEvent[] {
  const inForce = new Map(civics.rulebook.rules.map((rule) => [rule.id, rule]));
  const latest = new Map(civics.rulebook.rules.map((rule) => [rule.id, rule.version]));
  const events: LawEvent[] = [];
  for (const change of agendaOrder(civics.agenda)) {
    const at = "On " + lawWhen(change) + ", ";
    if (change.kind === "enact" || change.kind === "amend") {
      const current = inForce.get(change.rule.id);
      if (change.kind === "enact" && current) throw Error(at + "rule " + change.rule.id + " is already in force; amend it instead.");
      if (change.kind === "amend" && !current) throw Error(at + "rule " + change.rule.id + " is not in force, so it cannot be amended.");
      const rule = { ...change.rule, version: (latest.get(change.rule.id) ?? 0) + 1 };
      if (rule.version > 999) throw Error("Rule " + rule.id + " has too many versions.");
      inForce.set(rule.id, rule);
      latest.set(rule.id, rule.version);
      events.push({ change, version: rule.version, rule });
    } else {
      const current = inForce.get(change.ruleId);
      if (!current) throw Error(at + "rule " + change.ruleId + " is not in force.");
      if (change.kind === "repeal") {
        inForce.delete(change.ruleId);
        events.push({ change, version: 0, rule: undefined });
      } else events.push({ change, version: current.version, rule: current });
    }
  }
  return events;
}

/** The rules in force after some of the history has played, in rulebook order, then by enactment. */
export function rulesInForce(civics: Civics, played: readonly LawEvent[]): CivicRule[] {
  const rules = new Map(civics.rulebook.rules.map((rule) => [rule.id, rule]));
  for (const { change, rule } of played) {
    if (change.kind === "repeal") rules.delete(change.ruleId);
    else if (rule && change.kind !== "report") rules.set(rule.id, rule);
  }
  return [...rules.values()];
}

/** Every rule id the code ever holds: the opening rules, then those the agenda enacts. */
export function civicRuleIds(civics: Civics): string[] {
  return [...new Set([...civics.rulebook.rules.map((rule) => rule.id),
    ...civics.agenda.flatMap((change) => (change.kind === "enact" ? [change.rule.id] : [])) ])];
}

const needs: Readonly<Record<LawChange["kind"], CivicPermission>> = { enact: "enact", amend: "enact", repeal: "enact", report: "enforce" };

/** Checks the civic order against the rest of the project and throws a message the editor can show. */
export function checkCivics(project: CivicProject): void {
  const parsed = project.civics === undefined ? undefined : civicsSchema.safeParse(project.civics);
  if (parsed && !parsed.success) {
    const issue = parsed.error.issues[0];
    throw Error("The civic order is invalid at " + (issue?.path.join(".") || "its root") + ": " + (issue?.message ?? "unknown problem") + ".");
  }
  for (const person of project.people)
    if (person.civicRole !== undefined && !roleOf(project, person) && !isCharacterRole(person.civicRole))
      throw Error(person.name + " holds the role " + person.civicRole + ", which is not in the role catalog.");
  if (!parsed) return;
  const civics = parsed.data;
  const roles = new Map<string, CivicRole>();
  for (const role of civics.roles) {
    if (roles.has(role.id)) throw Error("Two roles share the id " + role.id + ".");
    roles.set(role.id, role);
  }
  for (const role of civics.roles) {
    if (role.reportsTo === null) continue;
    const superior = roles.get(role.reportsTo);
    if (!superior) throw Error(role.name + " reports to " + role.reportsTo + ", which is not in the role catalog.");
    if (superior.rank >= role.rank) throw Error(role.name + " must report to a role of higher rank than its own.");
  }
  if (civics.government) {
    const seat = project.teams.find((team) => team.id === civics.government?.seat);
    if (!seat) throw Error("The government sits in " + civics.government.seat + ", which is not a group in this project.");
    if (!governmentPlaceKinds.includes(seat.buildingUse ?? ""))
      throw Error("The government must sit in a city hall; " + seat.name + " is not one.");
  }
  const ruleIds = new Set<string>();
  for (const rule of civics.rulebook.rules) {
    if (ruleIds.has(rule.id)) throw Error("Two rules share the id " + rule.id + ".");
    ruleIds.add(rule.id);
  }
  const people = new Map(project.people.map((person) => [person.id, person]));
  const changeIds = new Set<string>();
  for (const change of civics.agenda) {
    if (changeIds.has(change.id)) throw Error("Two agenda items share the id " + change.id + ".");
    changeIds.add(change.id);
    const by = people.get(change.by);
    if (!by) throw Error("Agenda item " + change.id + " is made by " + change.by + ", who is not in this project.");
    if (!roleOf(project, by)?.permissions.includes(needs[change.kind]))
      throw Error(by.name + " has no role that may " + (change.kind === "report" ? "report violations." : change.kind + " rules."));
    if (change.kind === "report" && change.subject !== undefined && !people.has(change.subject))
      throw Error("Report " + change.id + " names " + change.subject + ", who is not in this project.");
  }
  const places = new Set([...project.teams, ...project.outdoorPlaces ?? []].map((place) => place.id));
  for (const rule of [...civics.rulebook.rules, ...civics.agenda.flatMap((c) => (c.kind === "enact" || c.kind === "amend" ? [c.rule] : []))]) {
    for (const id of rule.attributes) if (!roles.has(id)) throw Error("Rule " + rule.id + " applies to " + id + ", which is not in the role catalog.");
    if (rule.effect?.kind === "closed" && !places.has(rule.effect.place))
      throw Error("Rule " + rule.title + " closes " + rule.effect.place + ", which is not a place in this project.");
  }
  const hearing = civics.hearing;
  if (hearing) {
    const proposal = civics.agenda.find(c => c.id === hearing.proposal);
    if (proposal?.kind !== "enact" || proposal.rule.effect || proposal.rule.deontic !== "must-not")
      throw Error("A hearing needs a proposed prohibition without routine effects.");
    for (const change of civics.agenda) {
      if (change === proposal) continue;
      if (change.kind !== "repeal" || change.ruleId !== proposal.rule.id)
        throw Error("Only a sunset may accompany a hearing.");
    }
    const unique = (rows: { actor: string }[]) => new Set(rows.map(row => row.actor)).size === rows.length;
    if (![hearing.members, hearing.evidence, hearing.activities].every(unique)) throw Error("Duplicate hearing participant in a list.");
    for (const { actor } of hearing.members) {
      const member = people.get(actor);
      if (!member || !mayAct(project, member, "enact")) throw Error("Only lawmakers can vote.");
    }
    for (const { actor } of hearing.evidence) if (!people.has(actor)) throw Error("Unknown hearing witness.");
    for (const plan of hearing.activities) {
      if (!people.has(plan.actor) || !places.has(plan.place) || (plan.destination && !places.has(plan.destination))
        || Boolean(plan.destination) !== Boolean(plan.leaveAfter) || civics.policing?.assignments.some(a => a.officer === plan.actor))
        throw Error("Invalid hearing activity or destination.");
    }
  }
  if (civics.policing) {
    const cameraIds = new Set<string>();
    for (const camera of civics.policing.cameras) {
      if (cameraIds.has(camera.id)) throw Error("Two cameras share the id " + camera.id + ".");
      cameraIds.add(camera.id);
      if (!places.has(camera.place)) throw Error("Camera " + camera.id + " is placed at " + camera.place + ", which is not a place in this project.");
    }
    const assignedOfficers = new Set<string>();
    for (const assignment of civics.policing.assignments) {
      if (assignedOfficers.has(assignment.officer)) throw Error("Officer " + assignment.officer + " has duplicate camera assignments.");
      assignedOfficers.add(assignment.officer);
      const officer = people.get(assignment.officer);
      if (!officer) throw Error("Camera assignment names " + assignment.officer + ", who is not in this project.");
      if (!roleOf(project, officer)?.permissions.includes("enforce"))
        throw Error(officer.name + " has no role that may read police camera reports.");
      for (const cameraId of assignment.cameraIds)
        if (!cameraIds.has(cameraId)) throw Error("Officer " + officer.name + " is assigned camera " + cameraId + ", which is not configured.");
    }
    if (civics.policing.station !== undefined) {
      const station = project.teams.find((team) => team.id === civics.policing?.station);
      if (!station) throw Error("The police station " + civics.policing.station + " is not a group in this project.");
      if (!policeStationPlaceKinds.includes(station.buildingUse ?? ""))
        throw Error("The police station must be a police-station building; " + station.name + " is not one.");
    }
    const allRuleIds = new Set(civicRuleIds(civics));
    for (const binding of civics.policing.incidentRules ?? []) {
      if (!allRuleIds.has(binding.ruleId))
        throw Error("Incident rule binding for " + binding.activity + " names " + binding.ruleId + ", which is not in the rulebook.");
      for (const place of binding.places ?? [])
        if (!places.has(place)) throw Error("Incident rule binding for " + binding.activity + " names " + place + ", which is not a place in this project.");
    }
  }
  lawHistory(civics);
}

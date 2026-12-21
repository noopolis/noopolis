// A new agent, set up live: it joins its group at once with a name fitting the city (a household's family name when it
// joins one) and a role fitting the group, so the map and the canvas show it while its short step (name, role, look)
// is open. Cancelling takes it out again.
import { isSimulation, nthFace, sceneLayout, suggestCallSign, suggestMemberName, suggestRole, uid, type Person, type Society, type Team } from "@noopolis/model";
import { robotFaces } from "@noopolis/ui";
import { rolePlace, type AgentDraft, type DraftReturn } from "../shared/index.ts";

/** Adds a new agent to `group` (none: the project itself). */
export function startAgent(s: Society, group: Team | undefined, inline: boolean, back: DraftReturn): { person: Person; draft: AgentDraft } {
  const taken = s.people.map((p) => p.name);
  const name = isSimulation(s) || !robotFaces
    ? suggestMemberName(taken, group?.groupType === "Household" ? group.name : undefined, sceneLayout(s))
    : suggestCallSign(taken);
  // A role its group has nobody in yet, where it can.
  const roles = group ? s.people.filter((p) => p.teamIds.includes(group.id)).map((p) => p.role) : [];
  const person: Person = {
    id: uid(name), name, role: suggestRole(group?.groupType, rolePlace(s, group), roles), portrait: isSimulation(s) ? nthFace(s.people.length) : -1, traits: [], story: "", goal: "", instructions: "", tools: [],
    teamIds: group ? [group.id] : s.rootGroupId ? [s.rootGroupId] : [],
  };
  s.people.push(person);
  return { person, draft: { kind: "agent", id: person.id, group: group?.id ?? null, inline, stale: false, back } };
}

/** Takes the new agent out of the project. */
export function dropAgent(s: Society, draft: AgentDraft): void {
  s.people = s.people.filter((p) => p.id !== draft.id);
  s.relations = s.relations.filter((r) => r.from !== draft.id && r.to !== draft.id);
}

import type { Person, Society } from "../project/schema.ts";

/**
 * The design narrowed to `agents`, the teams that hold them (and their parents) and the ties between what is left.
 * A group nobody is in (an empty household, a one-click cafe, a team still being filled) is a place in the world,
 * not an agent team, so the organization leaves it out instead of failing. The root group always stays.
 */
export function occupiedView(society: Society, agents: readonly Person[] = society.people): Society {
  const ids = new Set(agents.map((person) => person.id));
  const parent = new Map(society.teams.map((team) => [team.id, team.parentId]));
  const kept = new Set<string>(society.rootGroupId ? [society.rootGroupId] : []);
  for (const person of agents)
    for (const id of person.teamIds)
      for (let team: string | null | undefined = id; team && !kept.has(team); team = parent.get(team)) kept.add(team);
  if (agents.length === society.people.length && kept.size === society.teams.length) return society;
  const known = (id: string): boolean => ids.has(id) || kept.has(id);
  const teams = society.teams.filter((team) => kept.has(team.id)).map((team) =>
    team.mode === "hierarchical" && team.leadId && !known(team.leadId) ? { ...team, mode: "swarm" as const, leadId: null } : team);
  return { ...society, people: [...agents], teams, relations: society.relations.filter((tie) => known(tie.from) && known(tie.to)) };
}

// The world's newsroom, found in the project rather than declared: the organization whose groups hold the most people
// in news roles (editors, reporters, producers, columnists, ...), two at least. A world without one has no newsroom
// and the Systems panel says so.
import type { Society } from "@noopolis/model";

const NEWS_ROLE = /\b(editor|reporter|journalist|correspondent|columnist|anchor|newsreader|presenter|photojournalist|bulletin|broadcaster|news)/i;

export interface Newsroom { id: string; name: string; staff: number }

export function newsroomOf(project: Society): Newsroom | null {
  const children = new Map<string, string[]>();
  for (const team of project.teams) if (team.parentId) children.set(team.parentId, [...(children.get(team.parentId) ?? []), team.id]);
  const under = (id: string): Set<string> => {
    const out = new Set([id]);
    for (const child of children.get(id) ?? []) for (const each of under(child)) out.add(each);
    return out;
  };
  let best: Newsroom | null = null;
  for (const team of project.teams) {
    if (team.groupType !== "Organization") continue;
    const groups = under(team.id);
    const staff = project.people.filter((person) => NEWS_ROLE.test(person.role) && person.teamIds.some((id) => groups.has(id))).length;
    if (staff >= 2 && (!best || staff > best.staff)) best = { id: team.id, name: team.name, staff };
  }
  return best;
}

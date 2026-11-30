import { children, descendants } from "@noopolis/model";

// A resident can appear in several branches, but counts once in each branch.
export function groupScope(society, id) {
  const direct = children(society, id);
  const groups = direct.filter((n) => !n.teamIds), members = direct.filter((n) => n.teamIds);
  const owner = new Map(), summaries = new Map(), overlaps = new Map();
  for (const group of groups) {
    const subtree = descendants(society, group.id);
    for (const child of subtree) owner.set(child, group.id);
    summaries.set(group.id, { groups: subtree.size - 1, people: 0 });
  }
  const people = new Set(members.map((member) => member.id));
  let peopleInGroups = 0;
  for (const person of society.people) {
    const branches = [...new Set(person.teamIds.map((team) => owner.get(team)).filter(Boolean))].sort();
    if (!branches.length) continue;
    peopleInGroups++;
    people.add(person.id);
    for (const [index, a] of branches.entries()) {
      summaries.get(a).people++;
      for (const b of branches.slice(index + 1)) {
        const key = a + "/" + b;
        overlaps.set(key, (overlaps.get(key) || 0) + 1);
      }
    }
  }
  return { groups, members, summaries, overlaps, peopleInGroups, people: people.size };
}

import { descendants, entity } from "@noopolis/model";
import { groupScope } from "./group-scope.js";

export const mapSymbols = {
  district: "District",
  campus: "Campus",
  office: "Office",
  school: "School",
  house: "House",
  team: "Meeting table",
};

export function landmarkKind(s, node) {
  if (node.teamIds) return "person";
  if (node === s) return "society";
  if (typeof node.mapSymbol === "string" && Object.hasOwn(mapSymbols, node.mapSymbol)) return node.mapSymbol;
  if (node.groupType === "Household") return "house";
  if (node.groupType === "Circle") return "district";
  if (node.groupType === "Organization") {
    if (s.teams.some((t) => t.parentId === node.id && t.groupType === "Organization")) return "campus";
    return /\bschool\b/i.test(node.name) ? "school" : "office";
  }
  return "team";
}

export function orbitScope(s, focus = s.id, membersOnly = false) {
  const root = s.teams.find((t) => t.id === s.rootGroupId) || s;
  const candidate = entity(s, focus);
  const owner = candidate && candidate !== s && !candidate.teamIds ? candidate : root;
  const scope = groupScope(s, owner.id);
  const trail = [owner];
  for (let t = owner; t !== root; ) {
    t = s.teams.find((g) => g.id === t.parentId) || root;
    trail.unshift(t);
  }
  const nodes = [],
    links = [];
  function add(node, parent, count, type = landmarkKind(s, node)) {
    nodes.push({ id: node.id, node, type, count, parent });
    if (parent) links.push({ from: parent, to: node.id });
  }
  add(owner, null, scope.people);
  const tiny = owner === root && !membersOnly && s.people.length <= 6 && s.teams.length <= 10;
  if (tiny) {
    const included = new Set([root.id, ...s.teams.map((t) => t.id)]);
    for (const t of s.teams.filter((t) => t !== root)) {
      const ids = descendants(s, t.id);
      add(t, t.parentId || root.id, s.people.filter((p) => p.teamIds.some((id) => ids.has(id))).length);
    }
    for (const person of s.people) {
      const parents = person.teamIds.filter((id) => included.has(id));
      add(person, parents[0] || root.id);
      for (const id of parents.slice(1)) links.push({ from: id, to: person.id });
    }
  } else {
    if (!membersOnly) for (const group of scope.groups) add(group, owner.id, scope.summaries.get(group.id).people);
    if (membersOnly || (owner !== root && !scope.groups.length)) {
      for (const person of scope.members) add(person, owner.id);
    } else if (scope.members.length) {
      add(
        { id: owner.id + "/members", name: "Direct members", color: owner.color },
        owner.id,
        scope.members.length,
        "members",
      );
    }
  }
  return { root, owner, trail, nodes, links, tiny, membersOnly, relations: s.relations };
}

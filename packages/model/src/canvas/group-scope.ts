// Hierarchy scopes: what a group holds, counted once per branch, and the landmarks the hierarchy view shows.
import { children, descendants, entity, isPerson } from "../project/model-schema.ts";
import type { GraphNode, Person, Relation, Society, Team } from "../project/schema.ts";

export interface GroupSummary { groups: number; people: number }
export interface GroupScope {
  groups: Team[];
  members: Person[];
  summaries: Map<string, GroupSummary>;
  overlaps: Map<string, number>;
  peopleInGroups: number;
  people: number;
}

// A resident can appear in several branches, but counts once in each branch.
export function groupScope(society: Society, id: string): GroupScope {
  const direct = children(society, id);
  const groups = direct.filter((n): n is Team => !isPerson(n)), members = direct.filter(isPerson);
  const owner = new Map<string, string>(), summaries = new Map<string, GroupSummary>(), overlaps = new Map<string, number>();
  for (const group of groups) {
    const subtree = descendants(society, group.id);
    for (const child of subtree) owner.set(child, group.id);
    summaries.set(group.id, { groups: subtree.size - 1, people: 0 });
  }
  const people = new Set(members.map((member) => member.id));
  let peopleInGroups = 0;
  for (const person of society.people) {
    const branches = [...new Set(person.teamIds.map((team) => owner.get(team)).filter((b) => b !== undefined))].sort();
    if (!branches.length) continue;
    peopleInGroups++;
    people.add(person.id);
    for (const [index, a] of branches.entries()) {
      const summary = summaries.get(a);
      if (summary) summary.people++;
      for (const b of branches.slice(index + 1)) {
        const key = a + "/" + b;
        overlaps.set(key, (overlaps.get(key) || 0) + 1);
      }
    }
  }
  return { groups, members, summaries, overlaps, peopleInGroups, people: people.size };
}

export const mapSymbols = {
  district: "District",
  campus: "Campus",
  office: "Office",
  school: "School",
  house: "House",
  team: "Meeting table",
};
export type MapSymbol = keyof typeof mapSymbols;
export type LandmarkKind = MapSymbol | "person" | "society" | "members";

const isMapSymbol = (value: unknown): value is MapSymbol => typeof value === "string" && Object.hasOwn(mapSymbols, value);

export function landmarkKind(s: Society, node: GraphNode): LandmarkKind {
  if (isPerson(node)) return "person";
  if (node === s) return "society";
  if (isMapSymbol(node.mapSymbol)) return node.mapSymbol;
  if (node.groupType === "Household") return "house";
  if (node.groupType === "Circle") return "district";
  if (node.groupType === "Organization") {
    if (s.teams.some((t) => t.parentId === node.id && t.groupType === "Organization")) return "campus";
    return /\bschool\b/i.test(node.name) ? "school" : "office";
  }
  return "team";
}

// The "Direct members" stand-in for the people a group holds directly.
export interface MembersNode { id: string; name: string; color: unknown }
export type OrbitNode = { id: string; node: GraphNode | MembersNode; type: LandmarkKind; count: number | undefined; parent: string | null };
export type OrbitScope = {
  root: Society | Team;
  owner: Society | Team;
  trail: (Society | Team)[];
  nodes: OrbitNode[];
  links: { from: string; to: string }[];
  tiny: boolean;
  membersOnly: boolean;
  relations: Relation[];
};

export function orbitScope(s: Society, focus: string = s.id, membersOnly = false): OrbitScope {
  const root: Society | Team = s.teams.find((t) => t.id === s.rootGroupId) || s;
  const candidate = entity(s, focus);
  const owner: Society | Team = candidate && candidate !== s && !isPerson(candidate) ? candidate : root;
  const scope = groupScope(s, owner.id);
  const trail = [owner];
  for (let t = owner; t !== root; ) {
    const parentId = "parentId" in t ? t.parentId : null;
    t = s.teams.find((g) => g.id === parentId) || root;
    trail.unshift(t);
  }
  const nodes: OrbitNode[] = [],
    links: OrbitScope["links"] = [];
  function place(node: GraphNode | MembersNode, type: LandmarkKind, parent: string | null, count?: number): void {
    nodes.push({ id: node.id, node, type, count, parent });
    if (parent) links.push({ from: parent, to: node.id });
  }
  const add = (node: GraphNode, parent: string | null, count?: number): void => place(node, landmarkKind(s, node), parent, count);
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
    if (!membersOnly) for (const group of scope.groups) add(group, owner.id, scope.summaries.get(group.id)?.people);
    if (membersOnly || (owner !== root && !scope.groups.length)) {
      for (const person of scope.members) add(person, owner.id);
    } else if (scope.members.length) {
      place({ id: owner.id + "/members", name: "Direct members", color: owner.color }, "members", owner.id, scope.members.length);
    }
  }
  return { root, owner, trail, nodes, links, tiny, membersOnly, relations: s.relations };
}

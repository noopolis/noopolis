// What a project's simulation contains, grouped for the editor's outline: organizations with their groups and
// members, other teams, households, agents, outdoor places and public transport.
import { isPerson } from "./model-schema.ts";
import { effectivePublicTransport } from "./public-transport.ts";
import type { Society, Team } from "./schema.ts";
import { isOrganization } from "./society-edits.ts";
import { staffHomeOf } from "./whereabouts-defaults.ts";

export type OutlineKind = "organization" | "team" | "household" | "agent" | "place" | "transport";

export interface OutlineItem {
  id: string;
  kind: OutlineKind;
  name: string;
  detail: string;
  // The node the editor focuses for this item: the item itself, a place's district, or none for transport.
  focus: string;
  // Groups and members inside an organization or team.
  children: OutlineItem[];
}

export interface OutlineSection { kind: OutlineKind; items: OutlineItem[] }

const plural = (n: number, word: string): string => n + " " + word + (n === 1 ? "" : "s");
const sectionOrder: readonly OutlineKind[] = ["organization", "team", "household", "agent", "place", "transport"];

export function projectOutline(s: Society): OutlineSection[] {
  const byParent = new Map<string | null | undefined, Team[]>();
  for (const t of s.teams) byParent.set(t.parentId, [...(byParent.get(t.parentId) ?? []), t]);
  const members = (team: Team) => s.people.filter((p) => p.teamIds.includes(team.id));
  const groupKind = (team: Team): OutlineKind =>
    isOrganization(team) ? "organization" : team.groupType === "Household" ? "household" : "team";
  // An organization nests its groups; a team outside one (a district, a circle) lists only its own members.
  // Everyone in a group and, when it nests its groups, in those too, each counted once.
  const everyone = (team: Team, people = new Set<string>(), visited = new Set<string>()): Set<string> => {
    if (visited.has(team.id)) return people;
    visited.add(team.id);
    for (const p of members(team)) people.add(p.id);
    for (const child of byParent.get(team.id) ?? []) everyone(child, people, visited);
    return people;
  };
  // The homes made for a workplace's staff fold under that workplace, apart from the homes people made.
  const staffHomes = new Map<string, Team[]>();
  for (const t of s.teams) {
    const work = staffHomeOf(s, t);
    if (work) staffHomes.set(work.id, [...(staffHomes.get(work.id) ?? []), t]);
  }
  const group = (team: Team, nested: boolean): OutlineItem => {
    const people = members(team);
    const counted = nested ? everyone(team).size : people.length;
    return {
      id: team.id, kind: groupKind(team), name: team.name, detail: plural(counted, "agent"), focus: team.id,
      children: [...(nested ? (byParent.get(team.id) ?? []).map((child) => group(child, true)) : []),
        ...(staffHomes.get(team.id) ?? []).map((home) => ({ ...group(home, false), detail: "Where its people live", children: [] })),
        ...people.map((p) => ({ id: p.id, kind: "agent" as const, name: p.name, detail: p.role, focus: p.id, children: [] }))],
    };
  };
  // Organizations list their own groups; teams list only those outside any organization.
  const insideOrganization = (team: Team): boolean => {
    for (let at = s.teams.find((t) => t.id === team.parentId); at; at = s.teams.find((t) => t.id === at?.parentId))
      if (isOrganization(at)) return true;
    return false;
  };
  const top = s.teams.filter((t) => t.id !== s.rootGroupId && !insideOrganization(t) && !staffHomeOf(s, t));
  const groups = (kind: OutlineKind): OutlineItem[] => top.filter((t) => groupKind(t) === kind).map((t) => group(t, kind !== "team"));
  const districts = new Map<string, string>([[s.id, s.name], ...s.teams.map((t): [string, string] => [t.id, t.name])]);
  const transport = effectivePublicTransport(s);
  const sections: Record<OutlineKind, OutlineItem[]> = {
    organization: groups("organization"),
    team: groups("team"),
    household: groups("household"),
    agent: s.people.filter(isPerson).map((p) => ({ id: p.id, kind: "agent", name: p.name, detail: p.role, focus: p.id, children: [] })),
    place: (s.outdoorPlaces ?? []).map((place) => ({
      id: place.id, kind: "place", name: place.name, detail: [place.kind, districts.get(place.district)].filter(Boolean).join(" in "),
      focus: place.district, children: [],
    })),
    transport: [
      ...(transport.buses ? [{ id: "bus", kind: "transport" as const, name: "Bus service",
        detail: transport.buses.count ? transport.buses.count + (transport.buses.count === 1 ? " bus" : " buses") : "Buses", focus: "", children: [] }] : []),
      ...(transport.rail ? [{ id: "rail", kind: "transport" as const, name: transport.rail.mode === "tram" ? "Tram line" : "Train line",
        detail: transport.rail.mode === "tram" ? "Tram" : "Train", focus: "", children: [] }] : []),
    ],
  };
  return sectionOrder.map((kind) => ({ kind, items: sections[kind] }));
}

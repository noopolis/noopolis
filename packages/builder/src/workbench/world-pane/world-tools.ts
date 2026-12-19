// Pure directory search and summary helpers for the V33 World Tools docked panels (Find, Build, Measure).
import type { Society } from "@noopolis/model";

export type WorldToolId = "find" | "build" | "measure";
export type FindFilter = "all" | "people" | "places";

export interface DirectoryEntry {
  id: string;
  kind: "person" | "place";
  name: string;
  detail: string;
  action: "follow-agent" | "visit-place";
}

/** Lists searchable people and places for the docked Find panel. */
export function buildWorldDirectory(project: Society): DirectoryEntry[] {
  const teamNames = new Map(project.teams.map((team) => [team.id, team.name]));
  const people: DirectoryEntry[] = project.people.map((person) => {
    const primaryTeam = person.teamIds?.map((id) => teamNames.get(id)).find(Boolean);
    const detail = [person.role, primaryTeam].filter(Boolean).join(" · ") || "Resident";
    return {
      id: person.id,
      kind: "person",
      name: person.name,
      detail,
      action: "follow-agent",
    };
  });

  const places: DirectoryEntry[] = project.teams
    .filter((team) => team.id !== project.rootGroupId)
    .map((team) => {
      const members = project.people.filter((person) => person.teamIds?.includes(team.id)).length;
      const typeLabel = team.groupType || "Place";
      const detail = members > 0 ? `${typeLabel} · ${members} ${members === 1 ? "person" : "people"}` : typeLabel;
      return {
        id: team.id,
        kind: "place",
        name: team.name,
        detail,
        action: "visit-place",
      };
    });

  return [...people, ...places];
}

/** Filters directory entries by category and case-insensitive substring query. */
export function filterWorldDirectory(
  entries: readonly DirectoryEntry[],
  filter: FindFilter,
  query: string,
  limit = 14,
): DirectoryEntry[] {
  const needle = query.trim().toLowerCase();
  const matched: DirectoryEntry[] = [];
  for (const entry of entries) {
    if (filter === "people" && entry.kind !== "person") continue;
    if (filter === "places" && entry.kind !== "place") continue;
    if (needle && !entry.name.toLowerCase().includes(needle) && !entry.detail.toLowerCase().includes(needle)) continue;
    matched.push(entry);
    if (matched.length >= limit) break;
  }
  return matched;
}

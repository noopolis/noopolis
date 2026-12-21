// Pure directory search, recent-history and summary helpers for the V33 World Tools docked panels (Find, Build, Measure).
import { sceneLayout, type Person, type Society, type Team } from "@noopolis/model";
import { cityLandmarkSites } from "../../worlds/contract/index.ts";

export type WorldToolId = "find" | "build" | "measure";
export type FindFilter = "all" | "people" | "places";

export interface DirectoryEntry {
  id: string;
  kind: "person" | "place";
  name: string;
  detail: string;
  action: "follow-agent" | "visit-place";
  keywords?: string | undefined;
  landmark?: boolean | undefined;
  person?: Person | undefined;
  team?: Team | undefined;
}

const RECENT_PREFIX = "noopolis.v33.recent.";
const RECENT_LIMIT = 6;

/** Reads recently viewed person/place ids for a project from sessionStorage. */
export function readRecentDirectory(projectId: string): string[] {
  try {
    const raw = globalThis.sessionStorage?.getItem(RECENT_PREFIX + projectId);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Records a visited person/place id at the front of the project's recent list. */
export function recordRecentDirectory(projectId: string, id: string, current?: readonly string[]): string[] {
  if (!id) return [...(current ?? [])];
  const base = current ?? readRecentDirectory(projectId);
  const next = [id, ...base.filter((item) => item !== id)].slice(0, RECENT_LIMIT);
  try {
    globalThis.sessionStorage?.setItem(RECENT_PREFIX + projectId, JSON.stringify(next));
  } catch { /* sessionStorage is optional */ }
  return next;
}

/** Resolves recently viewed entries matching the active category filter. */
export function recentWorldDirectory(
  entries: readonly DirectoryEntry[],
  recentIds: readonly string[],
  filter: FindFilter,
): DirectoryEntry[] {
  if (recentIds.length === 0) return [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const result: DirectoryEntry[] = [];
  for (const id of recentIds) {
    const entry = byId.get(id);
    if (!entry) continue;
    if (filter === "people" && entry.kind !== "person") continue;
    if (filter === "places" && entry.kind !== "place") continue;
    result.push(entry);
  }
  return result;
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
      person,
    };
  });

  const landmarkSites: DirectoryEntry[] = cityLandmarkSites(sceneLayout(project)).map((site) => ({
    id: site.id,
    kind: "place",
    name: site.name,
    detail: site.detail,
    action: "visit-place",
    keywords: site.keywords,
    landmark: true,
  }));

  const places: DirectoryEntry[] = [
    ...landmarkSites,
    ...project.teams
      .filter((team) => team.id !== project.rootGroupId)
      .map((team) => {
        const members = project.people.filter((person) => person.teamIds?.includes(team.id)).length;
        const typeLabel = team.groupType || "Place";
        const detail = members > 0 ? `${typeLabel} · ${members} ${members === 1 ? "person" : "people"}` : typeLabel;
        return {
          id: team.id,
          kind: "place" as const,
          name: team.name,
          detail,
          action: "visit-place" as const,
          team,
        };
      }),
  ];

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
    if (
      needle
      && !entry.name.toLowerCase().includes(needle)
      && !entry.detail.toLowerCase().includes(needle)
      && !entry.keywords?.toLowerCase().includes(needle)
    ) continue;
    matched.push(entry);
    if (matched.length >= limit) break;
  }
  return matched;
}

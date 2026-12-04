import type { Society, Team } from "./schema.ts";
import type { TripSite } from "./project-config.ts";

// The design identifies a shared area within an existing group. Simfile gets
// a legal place ID and a scene anchor back to the same physical room.
const suffix = "/common";
const sharedPrefix = "shared_room_";
const sharedCollisionSuffix = "_area";
export const commonArea = (id: string): string => id + suffix;
export const commonAreaGroup = (key: unknown): string | null =>
  typeof key === "string" && key.endsWith(suffix) ? key.slice(0, -suffix.length) : null;

// Resolves a shared-room key (`shared_room_<id>` / `shared_room_<id>_area`) or `/common` anchor
// back to the underlying place id.
export function canonicalPlaceId(key: string, knownIds?: ReadonlySet<string>): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (knownIds?.has(trimmed)) return trimmed;
  const fromAnchor = commonAreaGroup(trimmed);
  const candidate = fromAnchor ?? trimmed;
  if (knownIds?.has(candidate)) return candidate;
  if (!candidate.startsWith(sharedPrefix)) return candidate;
  let stripped = candidate.slice(sharedPrefix.length);
  if (!knownIds || knownIds.has(stripped)) return stripped;
  while (stripped.endsWith(sharedCollisionSuffix)) {
    stripped = stripped.slice(0, -sharedCollisionSuffix.length);
    if (knownIds.has(stripped)) return stripped;
  }
  return candidate.slice(sharedPrefix.length);
}

export function tripSites(project: Society): TripSite[] {
  const sites: TripSite[] = [...project.teams, ...(project.outdoorPlaces || [])];
  const groups = new Map<string | null, Team>(project.teams.map(g => [g.id, g]));
  const taken = new Set([project.id, ...sites.map(s => s.id)]);
  const referenced = new Set<string>();
  for (const person of project.people) for (const trip of person.trips || [])
    for (const field of [trip.from, trip.to]) {
      const group = commonAreaGroup(field);
      if (group !== null && groups.has(group)) referenced.add(group);
    }
  for (const group of [...referenced].sort()) {
    const team = groups.get(group) as Team;
    let id = sharedPrefix + group;
    while (taken.has(id)) id += sharedCollisionSuffix;
    taken.add(id);
    sites.push({ id, anchor: commonArea(group), name: team.name + (team.groupType === "Household" ? " living room" : " meeting area") });
  }
  return sites;
}

import type { Society, Team } from "./schema.ts";
import type { TripSite } from "./project-config.ts";

// The design identifies a shared area within an existing group. Simfile gets
// a legal place ID and a scene anchor back to the same physical room.
const suffix = "/common";
export const commonArea = (id: string): string => id + suffix;
export const commonAreaGroup = (key: unknown): string | null => typeof key === "string" && key.endsWith(suffix) ? key.slice(0, -suffix.length) : null;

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
    let id = "shared_room_" + group;
    while (taken.has(id)) id += "_area";
    taken.add(id);
    sites.push({ id, anchor: commonArea(group), name: team.name + (team.groupType === "Household" ? " living room" : " meeting area") });
  }
  return sites;
}

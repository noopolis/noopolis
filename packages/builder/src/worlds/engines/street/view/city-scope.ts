import { civicStyles } from "@noopolis/model";
import { count } from "../../../../ui/index.ts";

const noun: Readonly<Record<string, string>> = { house: "home", school: "school", office: "workplace", park: "park" };

// The fields of a place, a room and a district's places the description reads.
interface ScopePlace {
  kind: string;
  use?: string;
  members: readonly { id: string }[];
  plan: { floors: readonly unknown[]; bedrooms?: number | undefined };
}
interface ScopeRoom { people: readonly unknown[]; delegation?: unknown; floor: number }

export function cityDescription({ place, room, sectionPlaces }: {
  place?: ScopePlace | null | undefined; room?: ScopeRoom | null | undefined; sectionPlaces: readonly ScopePlace[];
}): string {
  if (room) return count(room.people.length, room.delegation ? "representative" : "agent") + " · Floor " + (room.floor + 1);
  if (place) {
    if (place.kind === "park") return "Public park";
    const house = place.kind === "house";
    return [
      count(place.members.length, house ? "resident" : "agent"),
      house ? count(place.plan.bedrooms ?? 0, "bedroom") : count(place.members.length, "desk"),
      count(place.plan.floors.length, "floor"),
    ].join(" · ");
  }
  const homes = sectionPlaces.filter(p => p.kind === "house");
  const population = new Set((homes.length ? homes : sectionPlaces).flatMap(p => p.members.map(a => a.id)));
  const counts = new Map(Object.values(noun).map(name => [name, 0]));
  for (const p of sectionPlaces) {
    const type = (p.use ? civicStyles[p.use]?.noun : undefined) || noun[p.kind] || p.kind;
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return [
    ...[...counts].filter(([, n]) => n).map(([name, n]) => count(n, name)),
    count(population.size, homes.length ? "resident" : "agent"),
  ].join(" · ");
}

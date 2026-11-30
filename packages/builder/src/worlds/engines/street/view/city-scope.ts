// @ts-nocheck
import { civicStyles } from "@noopolis/model";
import { count } from "../../../../ui/index.ts";

const noun = { house: "home", school: "school", office: "workplace", park: "park" };

export function cityDescription({ place, room, sectionPlaces }) {
  if (room) return count(room.people.length, room.delegation ? "representative" : "agent") + " · Floor " + (room.floor + 1);
  if (place) {
    if (place.kind === "park") return "Public park";
    const house = place.kind === "house";
    return [
      count(place.members.length, house ? "resident" : "agent"),
      house ? count(place.plan.bedrooms, "bedroom") : count(place.members.length, "desk"),
      count(place.plan.floors.length, "floor"),
    ].join(" · ");
  }
  const homes = sectionPlaces.filter(p => p.kind === "house");
  const population = new Set((homes.length ? homes : sectionPlaces).flatMap(p => p.members.map(a => a.id)));
  const counts = new Map(Object.values(noun).map(name => [name, 0]));
  for (const p of sectionPlaces) {
    const type = civicStyles[p.use]?.noun || noun[p.kind];
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return [
    ...[...counts].filter(([, n]) => n).map(([name, n]) => count(n, name)),
    count(population.size, homes.length ? "resident" : "agent"),
  ].join(" · ");
}

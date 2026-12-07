// The room program of a landmark that houses a working organization (docs/cities.md): the rooms a floor holds
// besides its one-off rooms (those are in the plan's own floors), and a team's own room named for its work.
import { room } from "./city-map-rooms.ts";
import type { StreetRoom } from "./street-scene.ts";

/** A room's type and name. */
export type RoomName = readonly [type: string, name: string];

/** The spare rooms of each floor, its working rooms in turn; floors above the last take the last floor's. */
export const spareProgram = (floors: readonly (readonly RoomName[])[]) => (floor: number, slot: number): StreetRoom => {
  const names = floors[Math.min(floor, floors.length - 1)] ?? [];
  const [type, name] = names[slot % Math.max(1, names.length)] ?? ["office", "Office"];
  return room(type, name);
};

// The team most of a room's people belong to.
const teamOf = (r: StreetRoom): string => {
  const counts = new Map<string, number>();
  for (const id of r.people.flatMap((p) => p.teamIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
};

/** The name of a team's own room: the first rule its team, its name or its people's roles match, else the rules' names in turn. */
export const roomFor = (r: StreetRoom, rules: readonly (readonly [RegExp, string])[], i: number): string => {
  for (const text of [teamOf(r), r.name, r.people.map((p) => p.role).join(" ")]) {
    const hit = rules.find(([pattern]) => pattern.test(text));
    if (hit) return hit[1];
  }
  return rules[i % rules.length]?.[1] ?? r.name;
};

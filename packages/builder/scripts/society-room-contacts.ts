import type { World } from "./society-world.ts";

export function entryObservation(world: World, id: string, from: string | undefined) {
  const room = world.roomOf(id);
  if (!room || room === from || room === "outside" || world.placeOf(id)?.kind !== "home" || world.sleeping(id)) return {};
  const by = [...world.state.keys()].filter(other => other !== id && !world.sleeping(other) && world.inSight(other, id));
  const note = "At " + world.time() + " " + world.nameOf(id) + " stepped into the " + room + " while you were there.";
  return { sight: { id: "entry-" + world.record.length, by, note, at: world.seconds() } };
}

/** Home moves can commit between another resident's observations. Retain a
 * fleeting sighting for the next turn only. No destinations or current location. */
export function briefEntries(world: World, id: string) {
  const cues: { id: string; note: string }[] = [];
  const seen = new Set<string>();
  const home = world.placeOf(id);
  if (home?.kind !== "home" || world.sleeping(id)) return cues;
  for (let i = world.record.length - 1; i >= 0 && cues.length < 4; i--) {
    const e = world.record[i];
    if (!e || e.kind === "session" || (e.agent === id && ["wake", "sleep", "go", "arrive"].includes(e.kind))) break;
    if (e.kind !== "spot" || !e.agent || e.place !== home.id || !e.sight || typeof e.sight !== "object") continue;
    const sight = e.sight;
    if (!("at" in sight) || typeof sight.at !== "number") continue;
    const age = world.seconds() - sight.at;
    if (age < 0 || age > 120) break;
    if (seen.has(e.agent) || world.inSight(id, e.agent) || !("by" in sight) || !Array.isArray(sight.by)
      || !sight.by.includes(id) || !("note" in sight) || typeof sight.note !== "string"
      || !("id" in sight) || typeof sight.id !== "string") continue;
    seen.add(e.agent);
    cues.push({ id: sight.id, note: sight.note });
  }
  return cues.reverse();
}

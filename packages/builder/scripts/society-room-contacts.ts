import type { World } from "./society-world.ts";

export function entryObservation(world: World, id: string, from: string | undefined) {
  const room = world.roomOf(id);
  if (!room || room === from || room === "outside" || world.placeOf(id)?.kind !== "home" || world.sleeping(id)) return {};
  const by = [...world.state.keys()].filter(other => other !== id && !world.sleeping(other) && world.inSight(other, id));
  const note = "At " + world.time() + " " + world.nameOf(id) + " stepped into the " + room + " while you were there.";
  return { sight: { id: "entry-" + world.record.length, by, note, at: world.seconds() } };
}

/** A public movement of one item is visible to someone beside the shopper.
 * No basket contents, price, payment, private reservation or forced wake. */
export function basketObservation(world: World, id: string, label: string, change: "pick" | "return") {
  const by = [...world.state.keys()].filter(other => other !== id && world.nextTo(other, id));
  const note = "At " + world.time() + " you saw " + world.nameOf(id) + " put " + label
    + (change === "pick" ? " in the basket." : " back.");
  return { sight: { id: "basket-" + world.record.length, by, note, at: world.seconds() } };
}

/** Home entries and basket changes can happen between decisions. Retain
 * what was visible for one turn only. Never infer what is still there. */
export function briefEntries(world: World, id: string) {
  const cues: { id: string; note: string }[] = [];
  const seen = new Set<string>();
  const place = world.placeOf(id);
  if (!place || world.sleeping(id)) return cues;
  const home = place.kind === "home";
  if (!home && !world.shopFloor(place)) return cues;
  for (let i = world.record.length - 1; i >= 0 && cues.length < 4; i--) {
    const e = world.record[i];
    if (!e || e.kind === "session" || (e.agent === id && ["wake", "sleep", "go", "arrive"].includes(e.kind))) break;
    if (home ? e.kind !== "spot" : e.kind !== "pick" && e.kind !== "return-item") continue;
    if (!e.agent || e.place !== place.id || !e.sight || typeof e.sight !== "object") continue;
    const sight = e.sight;
    if (!("at" in sight) || typeof sight.at !== "number") continue;
    const age = world.seconds() - sight.at;
    if (age < 0 || age > 120) break;
    if (home && (seen.has(e.agent) || world.inSight(id, e.agent))) continue;
    if (!("by" in sight) || !Array.isArray(sight.by)
      || !sight.by.includes(id) || !("note" in sight) || typeof sight.note !== "string"
      || !("id" in sight) || typeof sight.id !== "string") continue;
    seen.add(e.agent);
    cues.push({ id: sight.id, note: sight.note });
  }
  return cues.reverse();
}

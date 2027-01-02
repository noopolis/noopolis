// A nod: a small act that needs no words, no hands and no pause in what somebody does.
import type { World } from "./society-world.ts";
import { GESTURES, type Acted } from "./society-world-types.ts";

const KEPT = 12;

/** People who can see this person now, each by @name. Sleep and a wall hide a gesture. */
export const gestureTargets = (world: World, id: string): string[] =>
  watchers(world, id).map(other => "@" + world.handles.get(other));
const watchers = (world: World, id: string) => world.sleeping(id) ? [] : [...world.state.keys()].filter(other => other !== id && world.inSight(id, other)
  && !world.sleeping(other) && typeof world.roomWalks.get(other) !== "object");

/** `use` on a person: thing "@name", action "nod". */
export function gesture(world: World, id: string, thing: string, said: string, acted: Acted): string | undefined {
  const action = GESTURES.find(g => g === said.trim().toLowerCase());
  const to = action && thing.trim().startsWith("@") ? world.who(thing) : undefined;
  if (!action || !to || to === id) return undefined;
  const seenBy = watchers(world, id);
  if (!seenBy.includes(to)) return world.nameOf(to) + " cannot see you.";
  const place = world.placeOf(id)?.id, room = world.roomOf(id), them = world.of(to);
  world.log("gesture", { agent: id, to, action, place, ...(room && { room }), seenBy });
  them.gestures = [...them.gestures ?? [], { from: id, action, at: world.seconds() }].slice(-KEPT);
  acted(id, action + "s to " + world.nameOf(to));
  for (const watcher of seenBy) if (watcher !== to) {
    const observer = world.of(watcher);
    observer.witnessedNods = [...observer.witnessedNods ?? [], {from:id,toName:world.nameOf(to),at:world.seconds()}].slice(-KEPT);
  }
  world.wake(to, "a " + action);
  return "You " + action + " to " + world.nameOf(to) + ".";
}

// What each agent wears over a mind run, as the world view draws it (docs/clothing.md): every change of clothes the
// run's world record gains (a wardrobe action, the dress rule, an operator edit) arrives from the mind worker at its
// own tick. A frame shows the outfit of its tick, live or replayed, so a figure changes from that tick on and a replay
// dresses it as the record does. Agents with no change keep the outfit the design starts them in.
import type { Clothes, WornChange } from "@noopolis/model";

type Track = Map<string, { tick: number; clothes: Clothes }[]>;
const runs = new Map<string, Track>();

/** Whether a mind worker message is a change of clothes. */
export const isWornChange = (value: unknown): value is WornChange => !!value && typeof value === "object" && "agent" in value &&
  typeof value.agent === "string" && "tick" in value && typeof value.tick === "number" && "clothes" in value && !!value.clothes &&
  typeof value.clothes === "object";

/** Keeps one change of clothes of a project's run. Changes arrive in record order. */
export function noteWorn(projectId: string, change: WornChange): void {
  let track = runs.get(projectId);
  if (!track) runs.set(projectId, track = new Map());
  let changes = track.get(change.agent);
  if (!changes) track.set(change.agent, changes = []);
  // An entry earlier than the last one (a run restarted at an earlier tick) drops what came after it.
  while ((changes.at(-1)?.tick ?? -Infinity) > change.tick) changes.pop();
  changes.push({ tick: change.tick, clothes: change.clothes });
}

/** Forgets a project's changes, when its run starts again. */
export const clearWorn = (projectId: string): void => { runs.delete(projectId); };

/** The outfit of every agent whose clothes changed at or before `tick`; undefined when none had. */
export function wornAtTick(projectId: string, tick: number): Readonly<Record<string, Clothes>> | undefined {
  const track = runs.get(projectId);
  if (!track) return undefined;
  let worn: Record<string, Clothes> | undefined;
  for (const [agent, changes] of track) {
    let found: Clothes | undefined;
    for (const change of changes) {
      if (change.tick > tick) break;
      found = change.clothes;
    }
    if (found) (worn ??= {})[agent] = found;
  }
  return worn;
}

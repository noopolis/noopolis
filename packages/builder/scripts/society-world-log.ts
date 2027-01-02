import type { InputWording } from "@noopolis/model";
import type { WorldView } from "./society-bodies.ts";
import { gestureSignal, type GestureSignal } from "./society-gesture-signal.ts";
import { dishSignal, type DishSignal } from "./society-dish-signal.ts";
import { thingSignals, type ThingsSignal } from "./society-thing-signal.ts";
import type { Left, WorldEntry } from "./society-world-types.ts";

/** One outstanding decision per actor. Attach evidence to the existing
 * public speech record only if that exact attempt reached the world.
 * A stale or rejected attempt cannot mark an identical future line. */
export function worldLog(record: WorldEntry[], view: WorldView, show?: (signal: GestureSignal | DishSignal | ThingsSignal) => void, left: () => readonly Left[] = () => []) {
  const pending = new Map<string, { text: string; evidence: InputWording }>();
  function submitted(agent: string, text: string, evidence: InputWording) {
    pending.set(agent, { text, evidence });
  }
  function log(kind: string, fields: Record<string, unknown>) {
    const { agent, text } = fields;
    if (kind === "session") pending.clear();
    const entry = { minute: view.minute, time: view.time, tick: view.tick ?? 0, kind, ...fields };
    if (typeof agent === "string" && ["say", "verb", "wake", "decided"].includes(kind)) {
      const match = pending.get(agent);
      pending.delete(agent);
      if (kind === "say" && match && match.text === text) {
        record.push({ ...entry, inputWording: match.evidence });
        return;
      }
    }
    record.push(entry);
    const signal = show && (gestureSignal(kind, entry) ?? dishSignal(kind, entry));
    if (signal) show(signal);
    if (show) for (const things of thingSignals(kind, entry, left)) show(things);
  }
  return { log, submitted };
}

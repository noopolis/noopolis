import type { InputWording } from "@noopolis/model";
import type { WorldView } from "./society-bodies.ts";
import type { WorldEntry } from "./society-world-types.ts";

/** One outstanding decision per actor. Attach evidence to the existing
 * public speech record only if that exact attempt reached the world.
 * A stale or rejected attempt cannot mark an identical future line. */
export function worldLog(record: WorldEntry[], view: WorldView) {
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
  }
  return { log, submitted };
}

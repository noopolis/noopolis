import type { WorldView } from "./society-bodies.ts";
import type { World, WorldEntry } from "./society-world.ts";

export interface WakeSignal { priority: number; reason: string; readySec: number }
type Followup = { signal: WakeSignal; place: string | undefined; spot: string | undefined; interrupted: boolean };
const followsMovement = new Set(["browsing", "moved room", "finished checkout"]);
const takesPrecedence = (a: WakeSignal, b?: WakeSignal) =>
  !b || a.priority > b.priority || (a.priority === b.priority && a.readySec < b.readySec);

/** Sensory cues coalesce into one decision. The physical check after moving has its own
 * due time, so a brief reply cannot replace it with a fresh several-minute idle interval. */
export function attentionQueue(world: World, view: WorldView) {
  const incoming = new Map<string, WakeSignal>(), follow = new Map<string, Followup>();
  const get = (id: string) => {
    const message = incoming.get(id), pending = follow.get(id);
    if (!pending) return message;
    const here = view.where(id);
    if (here.moving || here.place !== pending.place || world.of(id).spot !== pending.spot || world.sleeping(id) || world.activeTasks.has(id)) {
      follow.delete(id);
      return message;
    }
    return takesPrecedence(pending.signal, message) ? pending.signal : message;
  };
  const add = (id: string, signal: WakeSignal) => {
    if (followsMovement.has(signal.reason)) {
      follow.set(id, { signal, place: view.where(id).place, spot: world.of(id).spot, interrupted: false });
    } else if (takesPrecedence(signal, incoming.get(id))) incoming.set(id, signal);
  };
  const consume = (id: string) => {
    const chosen = get(id), pending = follow.get(id);
    if (pending?.signal === chosen) follow.delete(id);
    else if (pending) pending.interrupted = true;
    incoming.delete(id);
  };
  const settled = (id: string, events: readonly WorldEntry[], now: number, waitingFor?: string) => {
    const pending = follow.get(id);
    if (!pending?.interrupted) return;
    // The handler for a new location installs a fresh timer before this callback runs.
    const conversed = events.some(e => ["say", "phone", "post"].includes(e.kind));
    const chose = events.some(e => ["wait", "go", "spot", "leave", "board", "used", "take", "hand", "pick", "bank", "leave-item"].includes(e.kind));
    if (waitingFor || chose || !conversed) { follow.delete(id); return; }
    pending.interrupted = false;
    pending.signal.readySec = Math.max(now + 1, pending.signal.readySec);
  };
  return {
    get, add, consume, settled,
    forgetMovement: (id: string) => follow.delete(id),
    forgetSignal: (id: string) => incoming.delete(id),
    clear: () => { follow.clear(); incoming.clear(); },
  };
}

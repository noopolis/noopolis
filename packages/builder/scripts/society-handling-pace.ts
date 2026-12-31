import { chatStream } from "./chat-adapter.ts";
import type { RunModel, SocietyModule, StreamFn } from "./society-payload.ts";
import type { World, WorldEntry } from "./society-world.ts";

function handled(e: WorldEntry) {
  return e.kind === "hand" || e.kind === "leave-item" || e.kind === "take" || e.kind === "balance"
    || e.kind === "bank" && e.to === "person" && typeof e.action === "string" && /^transfer\s/iu.test(e.action);
}

/** Only a committed effect and a successful tool receipt finish the action.
 * A refused offer, a read, a purchase and a wage have different semantics. */
export function completedHandling(own: readonly WorldEntry[]) {
  let effect: WorldEntry | undefined;
  for (const e of own) {
    if (handled(e)) effect = e;
    if (e.kind !== "verb") continue;
    if (effect && e.ok === true && e.tick === effect.tick) {
      const expected = effect.kind === "take" ? "take" : effect.kind === "hand" || effect.kind === "leave-item" ? "hand" : "use";
      if (e.verb === expected) return true;
    }
    effect = undefined;
  }
  return false;
}

function justHandled(world: World, id: string) {
  const own: WorldEntry[] = [], tick = world.currentTick() ?? 0;
  for (let i = world.record.length - 1; i >= 0; i--) {
    const e = world.record[i];
    if (!e || e.tick !== tick || e.kind === "session") break;
    if (e.agent !== id) continue;
    if (e.kind === "decided" || e.kind === "wake") break;
    own.push(e);
  }
  return completedHandling(own.reverse());
}

/** The current model response can include both an action and speech.
 * Defer the next response to a fresh view of the world. The scripted
 * fixture advances its own cursor when it receives the tool result. */
export function paceHandling(mind: SocietyModule, run: RunModel, world: World, id: string, stream: StreamFn): StreamFn {
  if (run.source === "test") return stream;
  return (model, context, settings) => {
    if (context.messages?.at(-1)?.role !== "toolResult" || !justHandled(world, id)) return stream(model, context, settings);
    const api = model && typeof model === "object" && "api" in model && typeof model.api === "string" ? model.api : run.source;
    const close = chatStream(mind, { api, provider: run.provider, model: run.model },
      async () => ({ text: "Done.", calls: [], skipped: true }));
    return close(model, context, settings);
  };
}

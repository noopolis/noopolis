import { chatStream } from "./chat-adapter.ts";
import type { RunModel, SocietyModule, StreamFn } from "./society-payload.ts";
import type { World, WorldEntry } from "./society-world.ts";
export { bodyTurns } from "./society-body-turns.ts";

function handled(e: WorldEntry) {
  return e.kind === "hand" || e.kind === "leave-item" || e.kind === "take" || e.kind === "pick" || e.kind === "return-item" || e.kind === "balance"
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
      const expected = effect.kind === "take" ? ["take"] : effect.kind === "pick" ? ["take", "use"]
        : effect.kind === "hand" || effect.kind === "leave-item" || effect.kind === "return-item" ? ["hand"] : ["use"];
      if (typeof e.verb === "string" && expected.includes(e.verb)) return true;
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

/** One resident's body clock inside a turn. A finished physical step fills its
 * simulated second, so the next physical step or model response starts in the
 * following one. When the recording ends, the clock rewinds or the person falls
 * asleep first, nothing more happens in this turn. */
export function handlingPace(run: Pick<RunModel, "source">, world: World, id: string,
  advance: (id: string, tick: number) => Promise<boolean>, step: () => number) {
  let over = false;
  return {
    begin() { over = false; },
    ended: () => over,
    async ready() {
      // A coarse timestamp can already contain several independent steps.
      if (!over && run.source !== "test" && justHandled(world, id) && step() <= 1)
        over = !await advance(id, world.currentTick() ?? 0) || world.sleeping(id);
      return !over;
    },
  };
}
export type HandlingPace = ReturnType<typeof handlingPace>;

/** The current model response can include both an action and speech.
 * Pi awaits its stream factory. Allow a simulated second for a physical
 * step before the next response, retaining the actual result and current
 * decision. At the recording boundary finish without another model call. */
export function paceHandling(mind: SocietyModule, run: RunModel, pace: HandlingPace, stream: StreamFn) {
  return async (...[model, context, settings]: Parameters<StreamFn>) => {
    if (context.messages?.at(-1)?.role !== "toolResult") pace.begin();
    else if (!await pace.ready()) {
      const api = model && typeof model === "object" && "api" in model && typeof model.api === "string" ? model.api : run.source;
      const close = chatStream(mind, { api, provider: run.provider, model: run.model },
        async () => ({ text: "Done.", calls: [], skipped: true }));
      return close(model, context, settings);
    }
    return stream(model, context, settings);
  };
}

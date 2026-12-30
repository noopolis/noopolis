import type { WakeTiming } from "@noopolis/model";
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import type { World, WorldEntry } from "./society-world.ts";

type Schedule = Exclude<WakeTiming["source"], "signal">;

/** The reason for a decision is recorded at selection. Rendering the prompt
 * can yield while the clock advances. Never include a private signal payload. */
export function decisionClock() {
  const scheduled = new Map<string, { source: Schedule; due: number; delaySec: number }>();
  const selections = new Map<string, { at: number; timing: WakeTiming }>();

  function schedule(id: string, now: number, delaySec: number, source: Schedule = "routine") {
    scheduled.set(id, { source, due: now + delaySec, delaySec });
  }

  function select(id: string, at: number, now: number, signalReadySec?: number) {
    const next = scheduled.get(id);
    if (signalReadySec !== undefined) {
      selections.set(id, { at, timing: { source: "signal", lateSec: now - signalReadySec } });
    } else if (next) {
      selections.set(id, { at, timing: { source: next.source, delaySec: next.delaySec, lateSec: now - next.due } });
    }
  }

  function timing(id: string, at: number) {
    const choice = selections.get(id);
    return choice?.at === at ? choice.timing : undefined;
  }

  /** People can finish talking at someone else's front door without choosing
   * a several-minute pause. Allow one further decision after a short silence.
   * A reply or any other stimulus can still get through first. */
  function visitor(world: World, spec: AgentMindSpec | undefined, at: number, now: number, own: readonly WorldEntry[]) {
    if (!spec?.home || spec.stationary || timing(spec.id, at)?.source === "visitor") return;
    const { id } = spec, place = world.placeOf(id), me = world.of(id);
    if (place?.kind !== "home" || place.id === spec.home || me.spot !== "doorway"
      || me.clockWait || me.waitingFor || world.activeTasks.has(id) || world.sleeping(id)) return;
    const said = me.said.at(-1);
    if (said?.place !== place.id || said.untilSec === undefined
      || !own.some(e => e.kind === "say" && e.line === said.line && e.spot === "doorway")
      || own.some(e => ["wait", "go", "leave", "board", "spot", "used", "phone-draft"].includes(e.kind))) return;
    const seconds = Math.max(0, said.untilSec - now) + 12 + hash(id + "/door/" + said.line) % 9;
    schedule(id, now, seconds, "visitor");
  }

  return { schedule, visitor, select, timing, due: (id: string) => scheduled.get(id)?.due,
    forget(id: string) { scheduled.delete(id); selections.delete(id); },
    reset() { scheduled.clear(); selections.clear(); },
  };
}

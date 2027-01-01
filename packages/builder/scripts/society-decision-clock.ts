import type { WakeTiming } from "@noopolis/model";
import { hash, type AgentMindSpec } from "./society-bodies.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";
import { physicalTurn } from "./society-turn-evidence.ts";
import { reactionSeconds } from "./society-wake-policy.ts";
import type { World, WorldEntry } from "./society-world.ts";

type Schedule = Exclude<WakeTiming["source"], "signal">;

/** The reason for a decision is recorded at selection. Rendering the prompt
 * can yield while the clock advances. Never include a private signal payload. */
export function decisionClock() {
  const scheduled = new Map<string, { source: Schedule; due: number; delaySec: number }>();
  const reconsidered = new Map<string, string>();
  const paused = new Set<string>();
  const noticed = new Map<string, string>();
  const selections = new Map<string, { at: number; timing: WakeTiming }>();

  function schedule(id: string, now: number, delaySec: number, source: Schedule = "routine") {
    scheduled.set(id, { source, due: now + delaySec, delaySec });
  }

  function select(id: string, at: number, now: number, signalReadySec?: number) {
    const next = scheduled.get(id);
    if (signalReadySec !== undefined) {
      selections.set(id, { at, timing: { source: "signal", lateSec: now - signalReadySec } });
    } else if (next) {
      if (next.source === "pause") paused.add(id);
      else paused.delete(id);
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

  /** Give an idle resident one chance to return to their own plans after
   * speaking or listening. Further chatter cannot renew it until they do
   * something physical or reach their next ordinary decision. */
  function pause(world: World, spec: AgentMindSpec, now: number, own: readonly WorldEntry[], listened: boolean) {
    const { id } = spec;
    if (physicalTurn(own) || own.some(e => e.kind === "dress" || e.kind === "balance")) { paused.delete(id); return false; }
    const place = world.placeOf(id), me = world.of(id);
    // Who calls out listens for the answer, wherever they are.
    const called = place && own.some(e => e.kind === "say" && e.agent === id && e.volume === "shout");
    const elsewhere = place?.kind !== "home" || place.id !== spec.home || me.outside || me.spot === "doorway";
    if (paused.has(id) || spec.stationary || elsewhere && !called || me.waitingFor || me.clockWait || me.stopWait || world.onLine(id)
      || walkingSecondsLeft(world, id) || world.activeTasks.has(id) || world.sleeping(id)) return false;
    const waits = own.filter(e => e.kind === "wait" && e.agent === id);
    const said = me.said.at(-1);
    const spoke = said?.place === place?.id && said.untilSec !== undefined
      && own.some(e => e.kind === "say" && e.agent === id && e.line === said.line);
    if (waits.length ? (!listened || spoke || waits.some(e => e.for)) : !spoke) return false;
    const delay = Math.max(0, (said?.untilSec ?? 0) - now) + 12 + hash(id + "/pause/" + now) % 9;
    schedule(id, now, delay, "pause");
    return true;
  }

  /** Somebody can choose a long wait while another person holds something out to them. They notice the hand once
   * more after a few seconds. Whether they take it is their own decision, and the same offer never asks again. */
  function heldOut(world: World, id: string, now: number, own: readonly WorldEntry[]) {
    if (!own.some(e => e.kind === "wait" && e.agent === id)) return false;
    const offer = world.offers.findLast(o => o.to === id && world.nextTo(o.from, id));
    const key = offer && (offer.transferId ?? [offer.from, offer.item.id, offer.minute].join("/"));
    if (!key || noticed.get(id) === key || world.sleeping(id)) return false;
    noticed.set(id, key);
    schedule(id, now, 5 + hash(id + "/offer/" + key) % 8, "waiting");
    return true;
  }

  /** A customer who paused without choosing a duration may notice another
   * person at the same counter. Offer one decision per receipt, even if an
   * earlier interruption wins. Neither the action nor a departure is scripted. */
  function afterTurn(world: World, spec: AgentMindSpec | undefined, at: number, now: number, own: readonly WorldEntry[], listened = false) {
    if (spec && (heldOut(world, spec.id, now, own) || pause(world, spec, now, own, listened))) return true;
    visitor(world, spec, at, now, own);
    if (!spec || spec.stationary || !own.some(e => e.kind === "wait" && e.agent === spec.id)
      || own.some(e => (e.kind === "wait" && e.for) || ["go", "leave", "board", "spot", "phone-draft", "pick", "bank"].includes(e.kind))) return false;
    const { id } = spec, place = world.placeOf(id), me = world.of(id);
    if (place?.kind !== "shop" || me.spot !== "checkout" || me.outside || me.clockWait || me.waitingFor
      || world.activeTasks.has(id) || world.sleeping(id) || world.isStaff(id, place)) return false;
    const sale = world.record.findLast(e => e.kind === "session" || e.agent === id && (
      ["arrive", "leave", "go", "board"].includes(e.kind) || e.kind === "bank" && /^pay basket\b/i.test(String(e.action))));
    if (sale?.kind !== "bank" || sale.place !== place.id || typeof sale.payment !== "string"
      || !sale.payment || reconsidered.get(id) === sale.payment) return false;
    if (![...world.state.keys()].some(peer => peer !== id && !world.isStaff(peer, place) && world.nextTo(id, peer))) return false;
    reconsidered.set(id, sale.payment);
    const delay = reactionSeconds("finished checkout", 2, false, hash(id + "/counter/" + sale.payment));
    schedule(id, now, Math.max(0, (me.said.at(-1)?.untilSec ?? 0) - now) + delay, "checkout");
    return true;
  }

  return { schedule, afterTurn, select, timing, due: (id: string) => scheduled.get(id)?.due,
    forget(id: string) { scheduled.delete(id); selections.delete(id); paused.delete(id); },
    reset() { scheduled.clear(); selections.clear(); reconsidered.clear(); paused.clear(); noticed.clear(); },
  };
}

// Where everybody stood and what they did indoors, kept step by step, so that the timeline shows a past moment with
// the poses of that moment. The minds report each change once; the world view only knows the moment it shows.
import { asideOf, clearMindHomeSpots, settleMindHomes, noteDishLeft, noteDishesCleared, noteThings, noteMindControlled, noteMindGesture, noteMindHomeAction, noteMindHomeSpot, noteMindSimTime, noteMindSleep } from "../../worlds/contract/index.ts";
import { isHomeAction } from "./mind-cognition.ts";
import { replayTick } from "./replay-tick.ts";

interface Kept { tick: number; sec?: number | undefined; event: object }
interface Clock { tick: number; sec?: number | undefined; tickSec?: number | undefined }
// `start`: the first step the run shows. Who is in the middle of something then has been for a while.
interface Tape { start?: number | undefined; controlled: readonly string[]; kept: Kept[]; now: Clock; shown?: { tick: number; next: number } | undefined; tasks: Map<string, string> }

const tapes = new Map<string, Tape>();
const text = (event: object, name: string): string => { const value: unknown = Reflect.get(event, name); return typeof value === "string" ? value : ""; };

const ACTS = ["drink", "give", "take", "nod"] as const;

// When somebody who drinks lifts the cup, in seconds from the start; a glass from the tap is filled first.
const SIPS: Readonly<Record<string, number>> = { "drink": 0, "drink water": 12 };

function apply({ tasks, now, start }: Tape, { tick, sec, event }: Kept): void {
  if (sec !== undefined) noteMindSimTime(sec);
  const agent = text(event, "agent"), place = text(event, "place");
  switch (Reflect.get(event, "kind")) {
    case "spot": noteMindHomeSpot(agent, place, text(event, "room"), Reflect.get(event, "onBed") === true); return;
    case "sleep": noteMindSleep(agent, Reflect.get(event, "asleep") === true, place || undefined); return;
    case "gesture": {
      const act = ACTS.find((name) => name === Reflect.get(event, "act")) ?? asideOf(text(event, "says")), after: unknown = Reflect.get(event, "after");
      if (act) noteMindGesture(agent, act, tick + (typeof after === "number" ? after / (now.tickSec ?? 1) : 0), text(event, "other") || undefined);
      return;
    }
    case "dish": {
      const room = text(event, "room"), named: unknown = Reflect.get(event, "of"), of = Array.isArray(named) ? named.filter((who): who is string => typeof who === "string") : [];
      if (text(event, "did") === "left") for (const who of of) noteDishLeft(place, room, who, text(event, "item") === "cup" ? "cup" : "plate");
      else noteDishesCleared(place, room, of, text(event, "did") === "clean");
      return;
    }
    case "things": {
      const things: unknown = Reflect.get(event, "things");
      if (Array.isArray(things)) noteThings(place, things.map((thing: object) => ({ item: text(thing, "item"), ...(text(thing, "spot") && { spot: text(thing, "spot") }) })));
      return;
    }
    default: {
      if (!isHomeAction(event)) return;
      const task = text(event, "taskId");
      // A stop that arrives late belongs to what the person did before, never to what they do now.
      if (event.durationSec === 0 && task && tasks.get(agent) !== task) return;
      if (event.durationSec === 0) tasks.delete(agent); else tasks.set(agent, task);
      // An act that already ran when the run opened names its work area beside the room.
      noteMindHomeAction(agent, place, text(event, "zone") || event.room, event.prop, event.action, event.durationSec, event.elapsedSec);
      // Nobody reported the sip of a drink that began before the run did.
      const lifts = tick === start && event.elapsedSec ? SIPS[event.action] : undefined;
      if (lifts !== undefined) noteMindGesture(agent, "drink", tick + (lifts - event.elapsedSec!) / (now.tickSec ?? 1));
    }
  }
}

/** A run starts: nobody is anywhere yet, and the world keeps its routine off those who decide for themselves. */
export function openIndoors(projectId: string, controlled: readonly string[]): void {
  tapes.set(projectId, { controlled, kept: [], now: { tick: -1 }, tasks: new Map() });
  clearMindHomeSpots();
  noteMindControlled(controlled);
}

/** The minds begin from nothing: what an earlier run of theirs said on its way out is forgotten, the moment stays. */
export function freshIndoors(projectId: string): void {
  const tape = tapes.get(projectId);
  if (!tape) return;
  tape.kept = [];
  showIndoors(projectId, replayTick(projectId));
}

/** The moment the live run shows. */
export function indoorClock(projectId: string, now: Clock): void {
  const tape = tapes.get(projectId);
  if (!tape) return;
  tape.now = now;
  tape.start ??= now.tick;
}

/** The step the minds are at. */
export const indoorTick = (projectId: string): number => tapes.get(projectId)?.now.tick ?? 0;

const INDOORS = new Set<unknown>(["spot", "home-action", "sleep", "gesture", "dish", "things"]);
/** Keeps an indoor change of the minds and shows it, unless the timeline shows the past or the change is of a past step
 * (`at`); false for any other message. */
export function noteIndoors(projectId: string, event: object, at?: { tick: number; sec?: number | undefined }): boolean {
  if (!INDOORS.has(Reflect.get(event, "kind"))) return false;
  const tape = tapes.get(projectId);
  if (!tape) return true;
  const change = { tick: at?.tick ?? tape.now.tick, sec: at ? at.sec : tape.now.sec, event };
  while ((tape.kept.at(-1)?.tick ?? -Infinity) > change.tick) tape.kept.pop();
  tape.kept.push(change);
  if (!at && replayTick(projectId) === undefined) {
    apply(tape, change);
    if (change.tick === tape.start) settleMindHomes();
  }
  return true;
}

/** Shows everybody as they were at `tick`, or as they are now without one. Playing on only adds what came since. */
export function showIndoors(projectId: string, tick?: number): void {
  const tape = tapes.get(projectId);
  if (!tape) return;
  const { now, kept } = tape, at = tick ?? now.tick, on = tick !== undefined && tape.shown && tape.shown.tick <= tick;
  let next = on ? tape.shown!.next : 0;
  if (!on) { clearMindHomeSpots(); noteMindControlled(tape.controlled); tape.tasks.clear(); }
  for (let change = kept[next]; change && change.tick <= at; change = kept[next]) { apply(tape, change); next++; }
  tape.shown = tick === undefined ? undefined : { tick, next };
  if (now.sec !== undefined) noteMindSimTime(now.sec - (now.tick - at) * (now.tickSec ?? 1));
}

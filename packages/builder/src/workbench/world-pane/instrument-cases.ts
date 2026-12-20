// The simulated case counter: people who first show a number of simulated symptoms (instrument-vitals.ts), counted once
// each by the place they last visited. A person standing in a place counts there; a person on the road counts at the
// place they left, as a transit case. Nothing counts before a baseline frame, across a jump of the clock, or for a
// group smaller than MIN_GROUP, so no single person's state shows.
import { CASE_LEVELS, MIN_GROUP, symptomCount, type CaseLevel, type ReadingVitals } from "./instrument-vitals.ts";

export interface CaseAgent { id: string; place?: string; moving: boolean }
export interface CaseState {
  seen: Record<CaseLevel, Set<string>>; last: Map<string, string>;
  /** What the newest frame changed, so a later frame of the same tick can take it back before it counts. */
  undo: { seen: [CaseLevel, string][]; last: [string, string | undefined][]; fresh: Map<string, PlaceCases> };
}
export interface PlaceCases { place: Record<CaseLevel, number>; transit: Record<CaseLevel, number> }

export const newCaseState = (): CaseState => ({ seen: { 1: new Set(), 2: new Set() }, last: new Map(), undo: { seen: [], last: [], fresh: new Map() } });

/** Takes back the newest frame's effect on the state; returns the cases it had counted per place so the caller can retract them. */
export function undoCases(state: CaseState): Map<string, PlaceCases> {
  for (const [level, id] of state.undo.seen) state.seen[level].delete(id);
  for (const [id, prev] of state.undo.last) { if (prev === undefined) state.last.delete(id); else state.last.set(id, prev); }
  const fresh = state.undo.fresh;
  state.undo = { seen: [], last: [], fresh: new Map() };
  return fresh;
}

/** New cases in this frame per place. `counting` is false for the baseline frame and after a jump: people are only marked. */
export function foldCases(agents: readonly CaseAgent[], vitals: Readonly<Record<string, ReadingVitals>> | undefined, state: CaseState, counting: boolean): Map<string, PlaceCases> {
  const out = new Map<string, PlaceCases>();
  state.undo = { seen: [], last: [], fresh: out };
  const standing = new Map<string, number>();
  let travelling = 0;
  for (const a of agents) {
    if (!vitals?.[a.id]) continue;
    if (a.place) standing.set(a.place, (standing.get(a.place) ?? 0) + 1);
    else if (a.moving) travelling += 1;
  }
  for (const a of agents) {
    const v = vitals?.[a.id];
    // Where a person was is known from the frame alone: a missing reading never leaves their last visit at an older place.
    if (a.place && state.last.get(a.id) !== a.place) { state.undo.last.push([a.id, state.last.get(a.id)]); state.last.set(a.id, a.place); }
    if (!v) continue;
    const count = symptomCount(v);
    const at = a.place ?? state.last.get(a.id);
    const readable = a.place ? (standing.get(a.place) ?? 0) >= MIN_GROUP : travelling >= MIN_GROUP;
    for (const level of CASE_LEVELS) {
      if (count < level || state.seen[level].has(a.id)) continue;
      if (counting && !(at && readable)) continue;
      state.seen[level].add(a.id);
      state.undo.seen.push([level, a.id]);
      if (!counting || !at) continue;
      const row = out.get(at) ?? { place: { 1: 0, 2: 0 }, transit: { 1: 0, 2: 0 } };
      row[a.place ? "place" : "transit"][level] += 1;
      out.set(at, row);
    }
  }
  return out;
}

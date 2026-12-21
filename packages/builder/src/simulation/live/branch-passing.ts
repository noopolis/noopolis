// Passers-by at a What if place, from each arm's own walking record: a person outdoors at the place's door (within
// PASS_RADIUS along the ground and LEVEL_GAP in height, so never a floor above or below it), while neither heading to
// it nor leaving it, and who did not enter it over the same ticks. Staff are left out. Each person counts once however
// often they pass, and an entrant is never a passer-by, so the two never overlap. Only people on foot count. The door
// is the place's walk node in the compiled layout, at its height; a layout without one falls back to where entrants
// last stood outdoors before stepping in, and until someone has entered, passing is not measured, and the result says
// so rather than reading zero.
import { position, type ArmTrace } from "./branch-trace.ts";

/** What an arm keeps for passing, clipped to the ticks both arms reached. */
export interface ArmPassingRecord { door?: { tick: number; points: number[][]; source: "layout" | "entrants" }; nearDoor: { tick: number; person: string }[] }

export type ArmPassing =
  | { measured: false; reason: string }
  | { measured: true; passers: string[]; entrants: string[]; doors: number; door: "layout" | "entrants" };

export const passingRecord = (trace: Pick<ArmTrace, "door" | "nearDoor">, end: number): ArmPassingRecord =>
  ({ ...(trace.door && { door: trace.door }), nearDoor: trace.nearDoor.filter((x) => x.tick < end) });

/** Passers-by and entrants over ticks [from, to), with `arrivals` the arm's non-staff arrivals at the place. */
export function passersBy(record: ArmPassingRecord, arrivals: readonly { person: string; tick: number }[], from: number, to: number): ArmPassing {
  if (!record.door) return { measured: false, reason: "the layout gives this place no door and nobody has entered it yet, so where its door stands is not known" };
  if (!record.door.points.length || !record.door.points.every((point) => position(point))) return { measured: false, reason: "where its door stands was recorded without a known position" };
  if (record.door.tick > from) return { measured: false, reason: "its door was first seen at tick " + record.door.tick + ", after the span starts" };
  const inSpan = <T extends { tick: number }>(x: T): boolean => x.tick >= from && x.tick < to;
  const entrants = [...new Set(arrivals.filter(inSpan).map((x) => x.person))].sort();
  const entered = new Set(entrants);
  const passers = [...new Set(record.nearDoor.filter(inSpan).map((x) => x.person))].filter((person) => !entered.has(person)).sort();
  return { measured: true, passers, entrants, doors: record.door.points.length, door: record.door.source };
}

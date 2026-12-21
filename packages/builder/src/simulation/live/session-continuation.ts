import type { BodyAct } from "./live-acts.ts";

export type ContinuationEdit =
  | { at: number; acts: BodyAct[] }
  | { at: number; until: number };

/** A world pass starts fresh. Only non-scripted acts and coarse seeks in the current pass affect its continuation. */
export function continuationEdits(previous: ContinuationEdit[], changes: ContinuationEdit[] | undefined, tick: number, passTicks?: number): ContinuationEdit[] {
  const first = passTicks ? Math.floor(tick / passTicks) * passTicks : 0;
  if (!changes?.length && (!previous.length || previous[0]!.at >= first)) return previous;
  return [...previous, ...changes ?? []].filter(edit => edit.at >= first);
}

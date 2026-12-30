// What the full house does from moment to moment: most sit and look, some lean forward, clap or lift an arm, a few stand up.
// At the end of a bout, and when something happens in the arena, whole groups clap and rise together.
import { boutEnds, type ColosseumSeat, type Stir } from "./colosseum-crowd.ts";
import { RANKS, rowAt } from "./colosseum-plan.ts";

/** In this order: a mood is a number of this list. The last two stand. */
export const DOES = ["sit", "lean", "clap", "raise", "up", "upclap"] as const;
type Shares = readonly [sit: number, lean: number, clap: number, raise: number, up: number, upclap: number];
const CALM: Shares = [.68, .17, .08, .025, .035, .01], BOUT: Shares = [.2, .1, .33, .12, .11, .14], WILD: Shares = [.08, .1, .2, .22, .2, .2];
/** Seconds somebody keeps at one thing, and how much later than the first the last of the house reacts. */
const CALM_LONG = 9, STIR_LONG = 3.6, LATE = 1.6;

/** How deep a row must be for somebody to stand up behind the heads of the row in front, metres. */
const STANDS = .65;
/** Those of rank keep their seat, and so do the narrow benches at the top, but for the first of them. */
export const keepsSeat = ({ rank, row }: Pick<ColosseumSeat, "rank" | "row">): boolean => {
  const own = RANKS.find(({ id }) => id === rank);
  return !own || rank === "podium" || row > 0 && rowAt(own, row).depth < STANDS;
};

const mix = (a: number, b: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** The mood of one moment: which number of `DOES` somebody shows. `seconds` goes on by itself. */
export function moodOf(minute: number, seconds: number, stir: Stir | undefined): (person: number, calm: boolean) => number {
  const level = Math.min(1, stir?.level ?? 0), loud = level > .02 || boutEnds(minute), long = loud ? STIR_LONG : CALM_LONG;
  const shares = CALM.map((v, k) => level > .02 ? v + (WILD[k]! - v) * Math.min(1, level * 1.15) : loud ? BOUT[k]! : v), sums = shares.map((_, k) => shares.slice(0, k + 1).reduce((a, b) => a + b, 0));
  return (person, calm) => {
    const spell = Math.floor((seconds - mix(person, 3) * (loud ? LATE : CALM_LONG)) / long), roll = mix(person, 1) < .55 ? mix(person >> 2, spell) : mix(person, spell + 9973);
    // Who keeps the seat claps instead.
    let k = 0;
    while (k < 5 && roll >= sums[k]!) k++;
    return calm && k > 3 ? 2 : k;
  };
}

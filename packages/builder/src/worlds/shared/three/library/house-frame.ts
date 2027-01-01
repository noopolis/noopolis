// A full house as its building hands it over: who sits where all day, and one frame of it.
import type { Act, Choice, Figure } from "./frame.ts";

/** Everybody who has a place, the same all day; a block is one run of them. */
export interface House {
  /** x, y of the feet and z of each, and the way they face. */
  readonly at: Float32Array; readonly ahead: Float32Array;
  /** Where the rows are lower than a seat: how far each sits under where they stand, world units. */
  readonly sink?: Float32Array;
  /** World units a metre. */
  readonly unit: number;
  /** The most of them drawn as single figures and in the light body, where fewer than usual do. */
  readonly most?: readonly [close: number, next: number];
  readonly who: readonly Choice[];
  readonly blocks: readonly { readonly first: number; readonly count: number }[];
}
export interface HouseFrame {
  readonly house: House;
  /** The blocks in sight, who of all is on their seat (1), and what somebody does now, a number of `ACTS`. */
  readonly seen: readonly number[]; readonly there: Uint8Array; does(person: number): number;
  readonly walkers: readonly Figure[];
  /** Everybody in the arena by their id: nobody else draws them in this frame. */
  readonly staged?: ReadonlySet<string>;
  /** Draws again: what is still loading shows also while the clock stands still. */
  again(): void;
}
/** What somebody on a seat does; from `up` on they stand, and `rise` leads there and back. */
export const ACTS = ["sit", "lean", "clap", "raise", "up", "upclap", "rise"] as const satisfies readonly Act[];
/** The frame whose walkers a list is: how it reaches what draws it (house-crowd.ts) past the painter. */
export const framesOf = new WeakMap<readonly Figure[], HouseFrame>();

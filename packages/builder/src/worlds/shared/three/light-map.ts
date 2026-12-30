import type { Point2 } from "../layout/index.ts";

// The night light of a map baked once into a four-channel texture over its ground: the light the lamps and the red
// windows throw on the ground round them (first and second), sampled by every lit surface by its x and z, and where
// those lights themselves are (third and fourth), which the water mirrors.
export interface LightMap {
  readonly width: number;
  readonly height: number;
  // Row by row from the near left corner, four bytes a texel.
  readonly data: Uint8Array;
  // The ground it spans: left, near, width and depth in units, and the ground's height.
  readonly frame: readonly [number, number, number, number];
  readonly floor: number;
  // How high over the ground the lamp heads and the accent windows of the last two channels shine.
  readonly sources: readonly [lamps: number, red: number];
  // RGB colour of the city's signature night light (defaults to Amsterdam red [1, 0.07, 0.16]).
  readonly accent?: readonly [number, number, number];
  // On hills the last channel holds the height of the ground near a light instead, in shares of this many units.
  readonly rise?: number;
  // The colour of its street lamps in the Detailed look (scene-light.ts lamplight without it).
  readonly lamp?: readonly [number, number, number];
  // Its single lamps, for the Detailed look (lamp-field.ts).
  readonly lamps?: LampSource | undefined;
}

export interface LampField {
  readonly width: number;
  readonly height: number;
  /** Four bytes a spot: the way to the lamps east and south (128 is none), their unblocked share, and the light of the shop
   * fronts (none under a station's roof). On hills the last is the height of the ground instead, in shares of `rise` units,
   * which is below 0 where street lamps stand on them and not the flames of an old city. */
  readonly data: Uint8Array;
  readonly rise?: number;
  readonly frame: readonly [number, number, number, number];
}

/** The single lamps of a map: the field of those it holds, and then of each place more lamps have come in at. */
export interface LampSource {
  all(): Generator<void, LampField>;
  /** The field round the next lamps that came in later, on the grid of the whole, or undefined when there are none. */
  more(): Generator<void, LampField> | undefined;
  /** Whether none ever comes in later, so that the field may go once the card has it. */
  fixed?(): boolean;
  /** The lamps that have come in later so far. */
  later(): readonly Point2[];
  /** Lays the pools and heads of such lamps into a copy of the baked night light. Gives the rows of bytes it changed. */
  lay(light: Uint8Array, lamps: readonly Point2[]): (readonly [start: number, count: number])[];
  /** The baked light the Detailed look takes at night in place of the map's, where its lamps stand elsewhere. */
  light?(): Generator<void, LightMap>;
}

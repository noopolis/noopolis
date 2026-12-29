import type { LampSource } from "./lamp-field.ts";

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
  // Its single lamps, for the Detailed look (lamp-field.ts).
  readonly lamps?: LampSource | undefined;
}

// What stays the same about the places along a walk's lanes: who may take each, their company, pace and drift. Worked
// out once for a walk's room, so a frame only moves the people.
import type { GroupColorKey } from "../../../shared/layout/index.ts";
import type { CrowdGroupBand, WalkPolyline } from "./street-crowd-index.ts";
import { APART, METRE, type WalkRoom } from "./street-crowd-room.ts";
import { draw, increment, mixSeed } from "./street-crowd-random.ts";

/** A lane's width, a place's length and the space between the people of two places. */
const LANE = .95 * METRE, SHORTEST = 6 * METRE, PLACE = 3 * METRE, MOST_LANES = 8;
export const CLEAR = .7 * METRE;
/** People of one group beside each other, and the row behind them. */
export const BESIDE = .66 * METRE, BEHIND = .8 * METRE;
/** Who walks together on a real street; the others walk alone. */
export const COMPANY: readonly CrowdGroupBand[] = [
  { kind: "couple", weight: .16, minSize: 2, maxSize: 2 },
  { kind: "friends", weight: .18, minSize: 2, maxSize: 3 },
  { kind: "family", weight: .1, minSize: 3, maxSize: 3 },
];
const GOLDEN = (Math.sqrt(5) - 1) / 2, UNEVEN = .12, TAU = Math.PI * 2;

/** The numbers of one place, in this order; `TAKEN` is the share of places taken from which on someone is here. */
export const TAKEN = 0, SIZE = 1, FAMILY = 2, SWING = 3, SWAY = 4, SWAYED = 5, SHIFT = 6, DRIFT = 7, DRIFTED = 8, SIDE = 9, DRIFTS = 10, GROUP = 11, PLACE_STRIDE = 12;

export interface LanePlaces {
  readonly room: WalkRoom;
  readonly seed: number;
  readonly guided: number;
  readonly groups: readonly GroupColorKey[];
  readonly bands: readonly CrowdGroupBand[];
  readonly lanes: number;
  /** Places of one lane, the length of each, where the first begins and how far they reach. */
  readonly places: number;
  readonly place: number;
  readonly end: number;
  readonly length: number;
  /** The people a taken place holds on average. */
  readonly heads: number;
  readonly values: Float32Array;
  /** The places of each lane, the first taken first. */
  readonly order: Uint32Array;
}

const known = new WeakMap<WalkPolyline, LanePlaces>();

/** Whether a lane is the one where people stand and talk, or the one where some run; the lanes a tour walks in are neither. */
export const restLane = (lanes: number, lane: number, guided: boolean): boolean => !guided && lanes > 4 && lane === lanes - 1;
export const runLane = (lanes: number, lane: number, guided: boolean, walk: WalkPolyline): boolean => !guided && lanes > 3 && walk.halfWidth >= 1 && lane === (lanes >> 1) - 1;
/** Which way a lane goes: people keep to the right. */
export const laneDir = (lanes: number, lane: number): number => lane * 2 >= lanes ? 1 : -1;

/** The places of a walk, `guided` being the way its tour goes or 0. None for a link of a few steps. */
export function lanePlaces(walk: WalkPolyline, room: WalkRoom, seed: number, guided: number, groups: readonly GroupColorKey[], bands: readonly CrowdGroupBand[]): LanePlaces | undefined {
  const last = known.get(walk);
  if (last && last.room === room && last.seed === seed && last.guided === guided && last.groups === groups && last.bands === bands) return last;
  const lanes = Math.max(2, Math.min(MOST_LANES, Math.floor((room.narrow + APART) / LANE)));
  // Nobody stands on the very end, where the next walk begins.
  const end = room.from + APART * .7, length = room.to - APART * .7 - end;
  if (length < SHORTEST) return undefined;
  const places = Math.max(1, Math.floor(length / PLACE)), place = length / places;
  const values = new Float32Array(lanes * places * PLACE_STRIDE), order = new Uint32Array(lanes * places);
  for (let lane = 0; lane < lanes; lane++) {
    const led = guided === laneDir(lanes, lane), run = runLane(lanes, lane, led, walk), offset = draw(mixSeed(seed, lane, 19));
    for (let i = 0; i < places; i++) {
      const own = mixSeed(seed, lane * 4096 + i, 17), pick = (k: number): number => draw((own + k * increment) >>> 0), at = (lane * places + i) * PLACE_STRIDE;
      let roll = pick(1), chosen: CrowdGroupBand | undefined;
      for (let b = 0; b < bands.length && !chosen; b++) {
        if (roll < bands[b]!.weight) chosen = bands[b];
        roll -= bands[b]!.weight;
      }
      const size = chosen && !run ? Math.min(3, chosen.minSize + Math.floor(pick(2) * (chosen.maxSize - chosen.minSize + 1))) : 1;
      const spare = Math.max(0, place - depthOf(size) - CLEAR) / 2, swing = spare * (.3 + .4 * pick(3)), side = run ? .5 : pick(9);
      // Steps of the golden ratio leave gaps of much the same size, whatever the share of places taken.
      values[at + TAKEN] = (i * GOLDEN + offset + pick(0) * UNEVEN) % 1;
      values[at + SIZE] = size;
      values[at + FAMILY] = chosen?.kind === "family" ? 1 : 0;
      values[at + SWING] = swing;
      values[at + SWAY] = 1 / (TAU * METRE * (9 + 8 * pick(5)));
      values[at + SWAYED] = pick(6);
      values[at + SHIFT] = (spare - swing) * (pick(4) * 2 - 1);
      values[at + DRIFT] = 1 / (TAU * METRE * (12 + 14 * pick(7)));
      values[at + DRIFTED] = pick(8);
      values[at + SIDE] = side;
      values[at + DRIFTS] = run ? 0 : Math.min(side, 1 - side, .2);
      values[at + GROUP] = Math.floor(pick(10) * groups.length);
      order[lane * places + i] = i;
    }
    order.subarray(lane * places, (lane + 1) * places).sort((a, b) => values[(lane * places + a) * PLACE_STRIDE]! - values[(lane * places + b) * PLACE_STRIDE]! || a - b);
  }
  const heads = 1 + bands.reduce((sum, band) => sum + band.weight * (Math.min(3, (band.minSize + band.maxSize) / 2) - 1), 0);
  const made: LanePlaces = { room, seed, guided, groups, bands, lanes, places, place, end, length, heads, values, order };
  known.set(walk, made);
  return made;
}

/** How long a party of `size` is. */
export const depthOf = (size: number): number => size > 2 ? BESIDE + BEHIND : size > 1 ? BESIDE : 0;

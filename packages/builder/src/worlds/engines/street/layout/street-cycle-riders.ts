// Places the riders a live frame reports per cycle link (`LiveFrame.cycleLinks`) along their links: spread out
// and rolling at cycling pace up to three abreast, kept to their lane's offset, or queued two abreast behind the
// stop line while the signal at the link's end shows red. A link draws only the riders that fit on it. Pure and
// view-only.
import { worldUnitsPerMeter } from "@noopolis/model";
import { CROWD_CLOCK_SECONDS } from "./street-walk-pace.ts";
import { CYCLE_ROW_STRIDE } from "../../../core/index.ts";

/** Drawn cruising pace, metres per second (about 15 km/h). */
const RIDE_MPS = 4.2;
const MAX_RIDERS_PER_LINK = 48;

export interface RiderPlacementInput {
  readonly rows: ArrayLike<number>;
  /** Visible ground box: min x, max x, min z, max z (`visibleGroundBounds`). */
  readonly bounds: readonly [number, number, number, number];
  /** The view's crowd clock (`crowdClock`). */
  readonly clock: number;
  readonly residentScale: number;
  readonly y: number;
  readonly maxTotal: number;
}

/**
 * One placed rider. `pose` holds x, y, z, heading and the distance it has rolled (0 while queued, which only its wheels
 * and cranks read) and is the same array every call, so read it
 * before returning: numbers handed over one by one would each be a heap number.
 */
export type RiderEmit = (pose: Float64Array, moving: boolean, id: string, slot: number) => void;

const placed = new Float64Array(5);

const fraction = (n: number): number => n - Math.floor(n);
const hash = (a: number, b: number): number => fraction(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);

/** Riders on every link that crosses the visible box, at most `maxTotal`; returns how many riders the rows hold. */
export function placeRiders(input: RiderPlacementInput, emit: RiderEmit): number {
  const { rows, bounds: [minX, maxX, minZ, maxZ], clock, residentScale, y, maxTotal } = input;
  const metre = worldUnitsPerMeter(residentScale);
  const step = RIDE_MPS * CROWD_CLOCK_SECONDS * metre, gap = 2.1 * metre, across = 0.32 * metre;
  let total = 0, drawn = 0;
  for (let i = 0; i + CYCLE_ROW_STRIDE <= rows.length; i += CYCLE_ROW_STRIDE) {
    const ax = rows[i]!, az = rows[i + 1]!, bx = rows[i + 2]!, bz = rows[i + 3]!, riders = rows[i + 4]!;
    total += riders;
    if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX || Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) continue;
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length < 1e-3) continue;
    const ux = dx / length, uz = dz / length, offset = rows[i + 5]!, held = rows[i + 6] === 1, slot = rows[i + 8]!;
    // Right of travel in the x/z plane, as the lowering offsets riders.
    const nx = -uz, nz = ux, heading = Math.atan2(dz, dx);
    // Each vehicle on a link starts its riders at its own place along it.
    const linkSeed = Math.round(ax * 7 + az * 13 + bx * 17 + bz * 19) + slot * 101;
    const stopAt = Math.max(0, length - Math.min(length * 0.35, 3.2 * metre));
    // A link shows the riders that fit on it without overlapping: three abreast rolling, two abreast queued.
    const room = held ? 2 * (Math.floor(stopAt / gap) + 1) : 3 * Math.max(1, Math.floor(length / gap));
    const count = Math.max(0, Math.min(MAX_RIDERS_PER_LINK, room, Math.round(riders), maxTotal - drawn));
    const start = hash(linkSeed, 0.5);
    for (let k = 0; k < count; k++) {
      let along: number, side: number, rolled = 0;
      if (held) {
        along = stopAt - Math.floor(k / 2) * gap;
        side = (k % 2 === 0 ? -1 : 1) * across * 0.6;
        if (along < 0) break;
      } else {
        const lap = start + (Math.floor(k / 3) + 0.4 * hash(linkSeed, k)) * 3 / count + (clock * step) / length;
        along = fraction(lap) * length;
        rolled = lap * length;
        side = ((k % 3) - 1) * across * 0.7 + (hash(k, linkSeed) - 0.5) * across * 0.3;
      }
      const x = ax + ux * along + nx * (offset + side), z = az + uz * along + nz * (offset + side);
      placed[0] = x; placed[1] = y; placed[2] = z; placed[3] = heading; placed[4] = rolled;
      emit(placed, !held, `cycle.${linkSeed}.${k}`, slot);
      drawn++;
    }
  }
  return total;
}

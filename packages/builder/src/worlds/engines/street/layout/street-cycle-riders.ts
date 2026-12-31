// Places the riders a live frame reports per cycle link (`LiveFrame.cycleLinks`) along their links: spread out
// and rolling at cycling pace up to three abreast, kept to their lane's offset, or queued two abreast behind the
// stop line while the signal at the link's end shows red. A link draws only the riders that fit on it. Pure and
// view-only.
import { worldUnitsPerMeter } from "@noopolis/model";
import { metres, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { ROAD_Y } from "./city-map-levels.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { CROWD_CLOCK_SECONDS } from "./street-walk-pace.ts";
import { CYCLE_ROW_STRIDE } from "../../../core/index.ts";

/** Drawn cruising pace, metres per second (about 15 km/h). */
const RIDE_MPS = 4.2;
const MAX_RIDERS_PER_LINK = 48;
const VEHICLE_MODES = new Set(["car", "drive", "van", "taxi", "bus", "tram"]);

export interface RiderObstacle {
  readonly x: number; readonly z: number; readonly cos: number; readonly sin: number;
  readonly halfLen: number; readonly halfWide: number;
}

export interface RiderVehiclePose {
  readonly mode?: string | undefined; readonly vehicleModel?: string | undefined;
  readonly at?: readonly number[] | undefined; readonly heading?: number | undefined;
  readonly alpha?: number | undefined; readonly offstage?: boolean | undefined;
  readonly underground?: boolean | undefined;
}

/** Converts surface road vehicles (cars, vans, taxis, buses, trams, parked or moving) into rider obstacle boxes. */
export function riderObstacles(vehicles: readonly RiderVehiclePose[] | undefined, scale: number): RiderObstacle[] | undefined {
  if (!vehicles?.length) return undefined;
  const dm = metres(1) * scale, out: RiderObstacle[] = [];
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i]!;
    if (v.offstage || v.underground || !v.mode || !VEHICLE_MODES.has(v.mode) || !v.at || v.at.length < 3) continue;
    if ((v.alpha ?? 1) < 0.2 || Math.abs((v.at[1] ?? ROAD_Y) - ROAD_Y) > 0.6) continue;
    const box = v.vehicleModel === "double-decker-bus" ? VEHICLE_SIZES["double-decker-bus"]
      : VEHICLE_SIZES[(v.mode === "car" || v.mode === "drive" ? "sedan" : v.mode) as keyof typeof VEHICLE_SIZES] ?? VEHICLE_SIZES.sedan;
    const h = v.heading ?? v.at[3] ?? 0;
    out.push({ x: v.at[0]!, z: v.at[2]!, cos: Math.cos(h), sin: Math.sin(h), halfLen: box.length * dm / 2, halfWide: box.width * dm / 2 });
  }
  return out.length ? out : undefined;
}

export interface RiderClearance {
  add(x: number, z: number, heading: number): void;
  hits(x: number, z: number, heading: number): boolean;
}

/** Spatial index of placed cyclists so street walkers never clip through a bicycle at crossings or shared streets. */
export function createRiderClearance(scale: number): RiderClearance {
  const dm = metres(1) * scale, cell = Math.max(2, 4 * dm), rl = 0.92 * dm, rw = 0.31 * dm, pw = 0.25 * dm, pad = 0.04 * dm;
  const cells = new Map<number, { x: number; z: number; c: number; s: number }[]>();
  const key = (ix: number, iz: number): number => ix * 65536 + iz;
  return {
    add(x, z, heading) {
      const k = key(Math.floor(x / cell), Math.floor(z / cell)), item = { x, z, c: Math.cos(heading), s: Math.sin(heading) };
      const list = cells.get(k);
      if (list) list.push(item); else cells.set(k, [item]);
    },
    hits(x, z, heading) {
      if (!cells.size) return false;
      const ix = Math.floor(x / cell), iz = Math.floor(z / cell), c = Math.cos(heading), s = Math.sin(heading);
      for (let gx = ix - 1; gx <= ix + 1; gx++) for (let gz = iz - 1; gz <= iz + 1; gz++) {
        const list = cells.get(key(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const r = list[i]!;
          if (boxOverlap(x, z, c, s, pw, pw, r.x, r.z, r.c, r.s, rl, rw, pad) > 0) return true;
        }
      }
      return false;
    },
  };
}

export interface RiderPlacementInput {
  readonly rows: ArrayLike<number>;
  /** Visible ground box: min x, max x, min z, max z (`visibleGroundBounds`). */
  readonly bounds: readonly [number, number, number, number];
  /** The view's crowd clock (`crowdClock`). */
  readonly clock: number;
  readonly residentScale: number;
  readonly y: number;
  readonly maxTotal: number;
  /** In the Detailed street, give riders space for handlebars and front boxes. */
  readonly library?: boolean;
  /** Road vehicles already placed on the street (`library` only): riders queue behind any vehicle blocking their path. */
  readonly obstacles?: readonly RiderObstacle[] | undefined;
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

interface Rider {
  x: number; z: number; ux: number; uz: number; paired: boolean;
}

// Two links can share pavement or cross. Reserve the actual footprint after the lane offset.
function reserve(cells: Map<number, Rider[]>, x: number, z: number, ux: number, uz: number): boolean {
  const key = Math.floor(x / 3.2) * 65536 + Math.floor(z / 3.2);
  let partner: Rider | undefined;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const group = cells.get(key + i * 65536 + j);
    if (!group) continue;
    for (const other of group) {
      const dx = x - other.x, dz = z - other.z;
      const along = Math.abs(dx * ux + dz * uz), across = Math.abs(dz * ux - dx * uz);
      if (along < 2.6 && across < .9) return false;
      const ahead = Math.abs(dx * other.ux + dz * other.uz), beside = Math.abs(dz * other.ux - dx * other.uz);
      if (ahead < 2.6 && beside < .9) return false;
      if (Math.abs(ux * other.ux + uz * other.uz) < .97) {
        if (along < 1.65 && ahead < 1.65 && across < 1.65 && beside < 1.65) return false;
      } else if ((along < 2.6 && across < 1.65) || (ahead < 2.6 && beside < 1.65)) {
        if (partner || other.paired) return false;
        partner = other;
      }
    }
  }
  if (partner) partner.paired = true;
  const rider = { x, z, ux, uz, paired: !!partner }, group = cells.get(key);
  if (group) group.push(rider);
  else cells.set(key, [rider]);
  return true;
}

/** Riders on every link that crosses the visible box, at most `maxTotal`; returns how many riders the rows hold. */
export function placeRiders(input: RiderPlacementInput, emit: RiderEmit): number {
  const { rows, bounds: [minX, maxX, minZ, maxZ], clock, residentScale, y, maxTotal } = input;
  const metre = worldUnitsPerMeter(residentScale);
  const step = RIDE_MPS * CROWD_CLOCK_SECONDS * metre, gap = 2.1 * metre, across = 0.32 * metre;
  const occupied = input.library ? new Map<number, Rider[]>() : undefined;
  let hitsObstacle: ((x: number, z: number, ux: number, uz: number) => boolean) | undefined;
  if (occupied && input.obstacles?.length) {
    const cell = 12 * metre, grid = new Map<number, RiderObstacle[]>(), key = (ix: number, iz: number): number => ix * 65536 + iz;
    for (const o of input.obstacles) {
      const k = key(Math.floor(o.x / cell), Math.floor(o.z / cell)), l = grid.get(k);
      if (l) l.push(o); else grid.set(k, [o]);
    }
    const rl = 0.92 * metre, rw = 0.31 * metre, pad = 0.04 * metre;
    hitsObstacle = (x, z, ux, uz) => {
      const ix = Math.floor(x / cell), iz = Math.floor(z / cell);
      for (let gx = ix - 1; gx <= ix + 1; gx++) for (let gz = iz - 1; gz <= iz + 1; gz++) {
        const list = grid.get(key(gx, gz));
        if (!list) continue;
        for (let m = 0; m < list.length; m++) {
          const o = list[m]!;
          if (boxOverlap(x, z, ux, uz, rl, rw, o.x, o.z, o.cos, o.sin, o.halfLen, o.halfWide, pad) > 0) return true;
        }
      }
      return false;
    };
  }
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
    if (occupied) {
      // The simulation writes consecutive rows per vehicle type on the same lane. Give them one queue.
      const first = i, seed = linkSeed - slot * 101;
      let requested = riders;
      while (i + 2 * CYCLE_ROW_STRIDE <= rows.length) {
        const next = i + CYCLE_ROW_STRIDE;
        if (rows[next] !== ax || rows[next + 1] !== az || rows[next + 2] !== bx || rows[next + 3] !== bz || rows[next + 5] !== offset) break;
        i = next;
        requested += rows[i + 4]!;
        total += rows[i + 4]!;
      }
      const clear = 3.15 * metre, room = held ? 1 + Math.max(0, Math.floor((stopAt - .45 * metre) / clear)) : Math.max(1, Math.floor(length / clear));
      let left = Math.min(MAX_RIDERS_PER_LINK, 2 * room, Math.round(requested), maxTotal - drawn);
      if (left <= 0) continue;
      // About half the riders have company. On a full lane, let more share without closing the gaps.
      let groups = Math.min(room, left - Math.floor(left * .26 + hash(seed, .25) * .5));
      const pitch = held ? Math.min(4.5 * metre, (stopAt - .45 * metre) / Math.max(1, groups - 1)) : length / groups;
      const slack = Math.max(0, pitch - clear), start = hash(seed, .5) * length + clock * step;
      let row = first, k = 0;
      for (let j = 0; groups > 0; j++, groups--) {
        const pair = hash(seed, j + .3) * groups < left - groups;
        const distance = j * pitch + (j ? hash(seed, j) * slack : 0);
        const firstSide = hash(seed, j + .1) < .5 ? 1 : -1;
        for (let n = 0; n < (pair ? 2 : 1); n++) {
          if (k >= rows[row + 4]!) { row += CYCLE_ROW_STRIDE; k = 0; }
          const type = rows[row + 8]!, stagger = n * (.12 + .3 * hash(seed, j + .6)) * metre;
          const rolled = held ? 0 : start + distance + stagger;
          const along = held ? Math.max(0, stopAt - distance - stagger) : fraction(rolled / length) * length;
          const side = offset + metre * (pair ? (n ? -1 : 1) * firstSide * .48 : .36 * (hash(seed, j + .2) - .5));
          // At a junction or behind a stopped vehicle, queue back along the link. Never back up beyond its start.
          let hitVeh = false;
          for (let back = 0; back <= (hitVeh ? 18 : 4.5) && back * metre <= along; back += back < 4.5 ? .45 : .9) {
            const x = ax + ux * (along - back * metre) + nx * side;
            const z = az + uz * (along - back * metre) + nz * side;
            if (hitsObstacle?.(x, z, ux, uz)) { hitVeh = true; continue; }
            if (!reserve(occupied, x / metre, z / metre, ux, uz)) continue;
            placed[0] = x; placed[1] = y; placed[2] = z;
            placed[3] = heading; placed[4] = held || hitVeh ? 0 : rolled - back * metre;
            emit(placed, !held && !hitVeh, `cycle.${seed + type * 101}.${k}`, type);
            drawn++;
            break;
          }
          k++; left--;
        }
      }
      continue;
    }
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

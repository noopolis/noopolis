// Fights in pairs on the sand of an arena by the clock: in by the gate, short advances and retreats, out the same way.
// Inferred: how long a fight takes, how many there are at once and every place on the sand.
import type { MapBuilding } from "./city-map-data.ts";
import { mToU, type AmphitheatreFrame } from "./pompeii-amphitheatre-plan.ts";
import { onGround } from "./pompeii-amphitheatre-ways-in.ts";
import { alongWay, hash01, leg, WALK_PACE_M, wayOf, type MovingPerson, type Way } from "./pompeii-venue-crowd.ts";
import type { Point3 } from "./street-path-types.ts";

export type UV = readonly [number, number];
export type Sand = Pick<AmphitheatreFrame, "at" | "tunnelFloorY">;
/** Where pairs fight, metres along the axes; where they come from, where the sand begins, and how far apart two walk. */
export interface Arena { readonly rings: readonly UV[]; readonly gate: number; readonly mouth: number; readonly file: number }
/** Somebody on the sand; in a fight, whether they strike (1) or guard themselves (0) now. */
export interface Fighting extends MovingPerson { readonly fights?: 0 | 1 }

/** A fight, minutes from one pair's entry to the next, and what of it is spent on the sand. */
export const BOUT_MIN = 15, BOUT_ENDS = 13;

const lines = new WeakMap<MapBuilding, Map<string, Way>>();
export function line(f: Sand, b: MapBuilding, key: string, points: readonly UV[], side = 0): Way {
  let kept = lines.get(b);
  if (!kept) lines.set(b, (kept = new Map()));
  const hit = kept.get(key);
  if (hit) return hit;
  const way = wayOf([leg(onGround(f, points, side))]);
  kept.set(key, way);
  return way;
}
export const facing = (f: Sand, from: UV, to: UV): number => { const a = f.at(...from), c = f.at(...to); return Math.atan2(c[1] - a[1], c[0] - a[0]); };
export const onSand = (f: Sand, [u, v]: UV): Point3 => { const [x, z] = f.at(u, v); return [x, f.tunnelFloorY(u, v) + 0.004, z]; };

/** One pair's turn on the sand, `t` minutes after the bout began. */
export function fight(f: Sand, b: MapBuilding, { rings, gate, mouth, file }: Arena, pair: readonly string[], ring: number, bout: number, t: number, emit: (person: Fighting) => void): void {
  const [cu, cv] = rings[ring]!, axis = 0.5 + ring * 1.1 + 0.35 * Math.sin(bout);
  pair.forEach((id, k) => {
    const sign = k ? 1 : -1, stand = (reach: number): UV => [cu + Math.cos(axis) * reach * sign, cv + Math.sin(axis) * reach * sign];
    const post = stand(1), way = line(f, b, `fight.${ring}.${k}.${bout}`, [[gate, sign * file], [mouth, sign * file], post]);
    const into = mToU((t - ring * 0.25) * WALK_PACE_M), out = mToU((t - BOUT_ENDS - ring * 0.12) * WALK_PACE_M);
    if (into < 0) return;
    if (into < way.length || out > 0) {
      const spot = out > 0 ? alongWay(way, out, true) : alongWay(way, into);
      if (spot) emit({ id, ...spot });
      return;
    }
    // Hold, then press forward or give ground: when one advances the other steps back.
    const beat = t * 1.6 + hash01(id) * 0.1 + ring * 0.37, turn = Math.floor(beat), along = beat - turn;
    const place = (n: number): number => (hash01(`${ring}.${bout}.${n}`) - 0.5) * 0.9;
    const from = place(turn), to = place(turn + 1), stepping = along < 0.45, eased = stepping ? along / 0.45 : 1, push = from + (to - from) * eased;
    const at = stand(1 + push * sign);
    emit({ id, at: onSand(f, at), heading: facing(f, at, stand(-1)), fights: (turn + k) % 2 ? 1 : 0, ...(stepping ? { stride: 10 - mToU(push * sign) } : { activity: (turn + k) % 2 ? "scanning" : "checking" }) });
  });
}

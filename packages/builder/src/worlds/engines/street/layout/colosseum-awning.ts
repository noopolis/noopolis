// The awning of the Colosseum: 240 masts on the stones of the top storey, ropes from them to an oval ring over the edge of
// the arena, and between the ropes strips of cloth that sailors of the fleet pull out and in (Historia Augusta, Commodus 15).
// The middle stays open. Which strips are out follows the sun; the texts give no numbers for that, so the rule is ours:
// a strip goes as far in as its shadow still falls on seats. Rain and strong wind bring it in (Martial 11.21, 14.29).
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { MAST_OUT, MAST_PLACES, MAST_STONE } from "./colosseum-outside.ts";
import { BAYS, depthOf, HALF_A, HALF_B, ovalPoint, PODIUM, RANKS, TOP, type ColosseumSite } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

export const STRIPS = BAYS * MAST_PLACES.length;
/** How many steps a strip has from rolled in at the masts to out at the ring. */
export const REACH = 8;
/** One number from 0 to REACH for each strip, going round from the east gate. */
export type AwningState = readonly number[];
export const FURLED: AwningState = Array.from({ length: STRIPS }, () => 0), SPREAD: AwningState = Array.from({ length: STRIPS }, () => REACH);

const MAST_TOP = TOP + 9, RING_HEIGHT = 44.5, RING_DEPTH = depthOf(PODIUM.front + 3.5);
const TIMBER = ancientPaint("timber", "#7a5a3c"), ROPE = "#a58a63";
/** Undyed linen, and strips in the yellow, red and rust that Lucretius saw colour the crowd below (4.75). */
const CLOTH = ["#efe5cf", "#efe5cf", "#d9a24c", "#efe5cf", "#efe5cf", "#b4573f"] as const;

/** The bay a rope hangs in, from its number. */
const ropeBay = (i: number): number => Math.floor(i / MAST_PLACES.length) + MAST_PLACES[i % MAST_PLACES.length]!;
/** Depth and height of a rope `t` of the way from its mast to the ring: it hangs through a little. */
export const ropeAt = (t: number): { depth: number; height: number } =>
  ({ depth: -MAST_OUT + (RING_DEPTH + MAST_OUT) * t, height: MAST_TOP - .4 + (RING_HEIGHT - MAST_TOP + .4) * t - 3.4 * Math.sin(Math.PI * t) });

/** Where the shadow of a place on the cloth falls on the seats: the radius share there, or undefined off the seats. */
function shades(bay: number, t: number, toSun: readonly [number, number, number]): boolean {
  const { depth, height } = ropeAt(t), [u, v] = ovalPoint(bay, depth);
  const lowest = RANKS[0]!.radius[0], highest = 76;
  // The seats rise outwards, so walk down the ray until it meets their slope.
  for (let h = height; h > 1; h -= 1.5) {
    const k = (height - h) / Math.max(.05, toSun[1]), x = u - toSun[0] * k, z = v - toSun[2] * k;
    const radius = HALF_B * Math.hypot(x / HALF_A, z / HALF_B), seat = 4 + (radius - 28) * .74;
    if (radius > highest) return false;
    if (h <= seat) return radius >= lowest;
  }
  return false;
}

/** The strips the sailors have out while the sun stands there (a unit vector to it along the axes of the building). */
export function awningForSun(toSun: readonly [number, number, number]): AwningState {
  if (toSun[1] < .05) return FURLED;
  return FURLED.map((_, i) => {
    const bay = ropeBay(i) + 1 / 6;
    let out = 0;
    for (let step = 1; step <= REACH; step++) if (shades(bay, step / REACH, toSun)) out = step;
    return out;
  });
}

/** Between two states, `amount` of the way: strips move one after the other round the building, as crews do. */
export const awningBetween = (from: AwningState, to: AwningState, amount: number): AwningState =>
  amount >= 1 ? to : from.map((a, i) => {
    const lag = (i % 12) / 12 * .35, t = Math.max(0, Math.min(1, (amount - lag) / .65));
    return Math.round(a + ((to[i] ?? 0) - a) * t);
  });

/** Masts, ropes and the ring: what stands there in any weather. */
export function drawAwningFrame(m: CitySolids, site: ColosseumSite): void {
  const p = (i: number, t: number, lift = 0): Point3 => { const { depth, height } = ropeAt(t); return site.at(ropeBay(i), depth, height + lift); };
  for (let i = 0; i < STRIPS; i++) {
    const [x, y, z] = site.at(ropeBay(i), -MAST_OUT, MAST_STONE), high = (MAST_TOP - MAST_STONE) / CITY_UNIT, r = .17 / CITY_UNIT, [nx, nz] = site.outward(ropeBay(i));
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + Math.atan2(nz, nx) + Math.PI / 4, b = a + Math.PI / 2;
      m.face([[x + r * Math.cos(a), y, z + r * Math.sin(a)], [x + r * Math.cos(b), y, z + r * Math.sin(b)], [x + r * .7 * Math.cos(b), y + high, z + r * .7 * Math.sin(b)], [x + r * .7 * Math.cos(a), y + high, z + r * .7 * Math.sin(a)]], TIMBER, j % 2 ? .82 : .95);
    }
    // Each rope is a standing ribbon, thin enough to vanish from afar.
    for (let j = 0; j < 6; j++) m.face([p(i, j / 6), p(i, (j + 1) / 6), p(i, (j + 1) / 6, .09), p(i, j / 6, .09)], ROPE, .9);
    const next = (i + 1) % STRIPS;
    m.face([p(i, 1, -.12), p(next, 1, -.12), p(next, 1, .14), p(i, 1, .14)], ROPE, .8);
  }
}

/** The cloth of one state: strips hang a little between their ropes, and what is not out lies rolled at the masts. */
export function drawAwningCloth(m: CitySolids, site: ColosseumSite, state: AwningState): void {
  for (let i = 0; i < STRIPS; i++) {
    const out = state[i] ?? 0, a = ropeBay(i), b = i + 1 < STRIPS ? ropeBay(i + 1) : BAYS + ropeBay(0), paint = CLOTH[i % CLOTH.length]!;
    const p = (across: number, t: number, drop = 0): Point3 => {
      const { depth, height } = ropeAt(t);
      return site.at(a + (b - a) * across, depth, height - .1 - drop);
    };
    if (out < REACH) {
      const t = Math.max(.012, out / REACH), fat = .25 + .45 * (1 - out / REACH);
      m.face([p(.06, t), p(.94, t), p(.94, t + .008, fat), p(.06, t + .008, fat)], paint, .9);
      m.face([p(.06, t + .016), p(.94, t + .016), p(.94, t + .008, fat), p(.06, t + .008, fat)], paint, .74);
      m.face([p(.06, t), p(.94, t), p(.94, t + .016), p(.06, t + .016)], paint, 1);
    }
    for (let j = 0; j < out; j++) {
      const t0 = j / REACH, t1 = (j + 1) / REACH, sag0 = .55 * (1 - t0 * .7), sag1 = .55 * (1 - t1 * .7);
      m.face([p(0, t0), p(.5, t0, sag0), p(.5, t1, sag1), p(0, t1)], paint, .97);
      m.face([p(.5, t0, sag0), p(1, t0), p(1, t1), p(.5, t1, sag1)], paint, 1);
    }
  }
}

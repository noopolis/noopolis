// The shaft of a column of the top colonnade on its base: turned round, with the swell of its sides, a ring at each end, and
// an Attic base of two rolls and a hollow on a square plate. Shafts found in the building are of one piece, of grey granite
// and of cipollino. Metres, from the floor to the foot of the capital.
import { StoneMesh, type P3, type StoneArrays, type StoneKind } from "../../../shared/three/index.ts";
import { COLONNADE } from "../layout/colosseum-plan.ts";
import { CAPITAL, SHAFT } from "../layout/colosseum-stones.ts";

/** The half circle of a roll that stands out to `r`, from height `y` over `high`. */
const roll = (r: number, y: number, high: number, n: number): (readonly [number, number])[] => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n - .5) * Math.PI; return [r - high / 2 + Math.cos(t) * high / 2, y + high / 2 + Math.sin(t) * high / 2]; });

export function columnStone(kind: StoneKind, fine: 0 | 1 | 2): StoneArrays {
  const m = new StoneMesh(), top = COLONNADE.capital - CAPITAL - COLONNADE.floor, sides = [40, 16, 8][fine]!, n = [7, 3, 1][fine]!, R = SHAFT, foot = .5;
  const shade = ([x, y, z]: P3): number => (y < foot ? .62 + .38 * Math.min(1, y / foot) : 1) * (.78 + .22 * Math.min(1, Math.max(0, z / Math.hypot(x, z) + 1))) * (1 - .4 * Math.max(0, (y - top + .5) / .5));
  const marble = { kind: "marble", seed: .62, light: shade } as const;
  m.box([-.64, 0, -.64], [.64, .16, .64], marble);
  if (fine === 2) { m.turned([[.62, .16], [.52, .46]], sides, marble); m.turned([[R, .46], [R * .9, top]], sides, { kind, light: shade }); return m.arrays(); }
  m.turned([...roll(.635, .16, .115, n), [.56, .275], [.56, .285], ...Array.from({ length: n }, (_, i): readonly [number, number] => { const t = i / n; return [.56 - .035 * Math.sin(t * Math.PI) - .02 * t, .29 + .055 * t]; }), [.545, .35], [.545, .36], ...roll(.575, .36, .08, n), [.525, .44], [.525, .46], [R * 1.045, .46]], sides, marble);
  // The shaft leaves its foot in a curve, swells to a third of its height and thins out above.
  const rise = fine ? 6 : 12, body = Array.from({ length: rise + 1 }, (_, i): readonly [number, number] => { const t = i / rise; return [R * (1 - .1 * t ** 1.9 + .006 * Math.sin(Math.min(1, t * 2) * Math.PI)), .56 + (top - .72) * t]; });
  m.turned([[R * 1.055, .46], [R * 1.055, .5], [R * 1.02, .525], ...body, [R * .92, top - .13], [R * .945, top - .115], [R * .945, top - .1], ...roll(R * .975, top - .09, .07, Math.max(2, n - 2)), [R * .9, top - .015], [R * .9, top]], sides, { kind, light: shade });
  return m.arrays();
}

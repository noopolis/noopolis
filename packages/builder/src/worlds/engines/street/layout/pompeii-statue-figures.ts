// The figures of the statue types (pompeii-statues.ts). Each is built from the head height `h`: the Roman honorific
// statue at 7.5 heads, the Hellenistic bronze at 8 (the canons of Polykleitos and Lysippos as the sources give them).
// Every pose is a reconstruction of a type, not a copy of one find.
import type { Material } from "../../../shared/layout/index.ts";
import { ball, band, block, limb, loft, type StatueSink, type V3 } from "./pompeii-statue-geometry.ts";

export interface Paints { flesh: Material; cloth: Material; trim: Material; hair: Material; metal: Material }

// A head of height h with hair and a neck, its centre at c.
function head(s: StatueSink, c: V3, h: number, p: Paints, tilt = 0): void {
  limb(s, [c[0] - .06 * h, c[1] - .9 * h, c[2]], [c[0], c[1] - .35 * h, c[2]], .17 * h, .16 * h, p.flesh);
  ball(s, c, .42 * h, .5 * h, .36 * h, p.flesh);
  ball(s, [c[0] - .06 * h - tilt, c[1] + .1 * h, c[2]], .44 * h, .42 * h, .39 * h, p.hair);
}

const feet = (s: StatueSink, h: number, zs: readonly number[], paint: Material): void => {
  for (const z of zs) block(s, .05 * h, 0, z - .14 * h, .62 * h, .13 * h, .28 * h, paint);
};

/** A togatus: citizen in a toga with its sinus fold, a scroll in the lowered right hand, the left arm bent in the folds (7.5 heads). */
export function togate(s: StatueSink, H: number, p: Paints): void {
  const h = H / 7.5, sh = .05 * h;
  loft(s, [[.02 * h, .58 * h, .72 * h], [2 * h, .52 * h, .64 * h], [3.8 * h, .48 * h, .58 * h, 0, sh]], p.cloth, 12);
  loft(s, [[3.8 * h, .48 * h, .58 * h, 0, sh], [4.8 * h, .5 * h, .66 * h, 0, sh], [5.9 * h, .46 * h, .74 * h, 0, sh], [6.2 * h, .22 * h, .46 * h, 0, sh]], p.cloth, 12);
  band(s, [.5 * h, 5.95 * h, -.72 * h + sh], [.5 * h, 5.95 * h, -.45 * h + sh], [.55 * h, 3.4 * h, .35 * h + sh], [.55 * h, 3.4 * h, .62 * h + sh], p.trim);
  limb(s, [0, 5.8 * h, -.74 * h + sh], [.2 * h, 4.9 * h, -.88 * h], .15 * h, .12 * h, p.cloth);
  limb(s, [.2 * h, 4.9 * h, -.88 * h], [.66 * h, 4.95 * h, -.55 * h], .12 * h, .09 * h, p.cloth);
  limb(s, [0, 5.8 * h, .74 * h + sh], [.04 * h, 4.5 * h, .82 * h], .15 * h, .11 * h, p.flesh);
  limb(s, [.04 * h, 4.5 * h, .82 * h], [.25 * h, 3.75 * h, .76 * h], .11 * h, .08 * h, p.flesh);
  limb(s, [.25 * h, 3.78 * h, .5 * h], [.25 * h, 3.78 * h, 1.02 * h], .07 * h, .07 * h, p.trim);
  head(s, [.02 * h, H - .5 * h, sh], h, p);
  feet(s, h, [-.22 * h, .22 * h], p.flesh);
}

/** A stolata: a woman in a long stola with the palla across the body and over the head, one hand at the veil (7.5 heads). */
export function stolate(s: StatueSink, H: number, p: Paints): void {
  const h = H / 7.5, sh = -.04 * h;
  loft(s, [[.02 * h, .5 * h, .6 * h], [2 * h, .38 * h, .5 * h], [3.9 * h, .34 * h, .46 * h, 0, sh], [4.7 * h, .4 * h, .54 * h, 0, sh],
    [5.9 * h, .38 * h, .66 * h, 0, sh], [6.2 * h, .2 * h, .42 * h, 0, sh]], p.cloth, 14);
  for (const z of [-.3, -.1, .1, .3]) band(s, [.4 * h, .1 * h, z * h], [.4 * h, .1 * h, (z + .08) * h], [.34 * h, 3.8 * h, (z + .08) * h], [.34 * h, 3.8 * h, z * h], p.trim);
  band(s, [.42 * h, 5.9 * h, -.7 * h], [.42 * h, 5.9 * h, -.3 * h], [.5 * h, 3.0 * h, .55 * h], [.5 * h, 3.0 * h, .95 * h], p.trim);
  limb(s, [0, 5.75 * h, .66 * h], [.3 * h, 5.2 * h, .74 * h], .14 * h, .1 * h, p.cloth);
  limb(s, [.3 * h, 5.2 * h, .74 * h], [.5 * h, 5.95 * h, .3 * h], .1 * h, .07 * h, p.flesh);
  limb(s, [0, 5.8 * h, -.66 * h], [.05 * h, 4.6 * h, -.72 * h], .14 * h, .1 * h, p.cloth);
  head(s, [.02 * h, H - .5 * h, sh], h, p);
  ball(s, [-.1 * h, H - .45 * h, sh], .5 * h, .56 * h, .46 * h, p.trim);
  feet(s, h, [-.2 * h, .2 * h], p.flesh);
}

/** A loricatus: a cuirassed general with pteryges, the paludamentum on the left shoulder, the right arm raised in address (7.5 heads). */
export function cuirassed(s: StatueSink, H: number, p: Paints): void {
  const h = H / 7.5;
  for (const side of [-1, 1]) {
    const z = side * .22 * h, weight = side > 0 ? 0 : .18 * h;
    limb(s, [0, 3.7 * h, z], [.05 * h + weight, 2.0 * h, z * 1.05], .24 * h, .16 * h, p.flesh);
    limb(s, [.05 * h + weight, 2.0 * h, z * 1.05], [weight * .3, .2 * h, z * 1.1], .15 * h, .1 * h, p.flesh);
  }
  loft(s, [[3.5 * h, .4 * h, .52 * h], [4.2 * h, .46 * h, .58 * h], [5.2 * h, .5 * h, .68 * h], [6.0 * h, .42 * h, .74 * h], [6.2 * h, .2 * h, .44 * h]], p.metal, 12);
  for (let i = 0; i < 10; i++) {
    const a = ((i + .5) / 10) * Math.PI * 2, b = ((i + 1.4) / 10) * Math.PI * 2, r = (k: number): [number, number] => [Math.cos(k) * .46 * h, Math.sin(k) * .58 * h];
    const [x0, z0] = r(a), [x1, z1] = r(b);
    band(s, [x0, 3.5 * h, z0], [x1, 3.5 * h, z1], [x0 * 1.12, 2.8 * h, z0 * 1.12], [x1 * 1.12, 2.8 * h, z1 * 1.12], p.metal);
  }
  band(s, [-.3 * h, 6.1 * h, -.74 * h], [-.3 * h, 6.1 * h, -.3 * h], [-.45 * h, 2.2 * h, -.3 * h], [-.45 * h, 2.2 * h, -.84 * h], p.cloth);
  limb(s, [0, 5.9 * h, .74 * h], [.5 * h, 5.5 * h, 1.0 * h], .15 * h, .1 * h, p.flesh);
  limb(s, [.5 * h, 5.5 * h, 1.0 * h], [1.0 * h, 6.0 * h, 1.05 * h], .1 * h, .07 * h, p.flesh);
  limb(s, [0, 5.9 * h, -.74 * h], [.1 * h, 4.8 * h, -.86 * h], .15 * h, .1 * h, p.flesh);
  limb(s, [.1 * h, 4.8 * h, -.86 * h], [.5 * h, 4.5 * h, -.7 * h], .1 * h, .08 * h, p.flesh);
  head(s, [.02 * h, H - .5 * h, 0], h, p);
  feet(s, h, [-.22 * h, .22 * h], p.flesh);
}

/** The dancing satyr: nude, weight on the left leg, the right knee raised, the body arched, one arm over the head, pointed ears and a tail (8 heads). */
export function dancingSatyr(s: StatueSink, H: number, p: Paints): void {
  const h = H / 8;
  limb(s, [0, 3.9 * h, -.15 * h], [.02 * h, 2.1 * h, -.12 * h], .24 * h, .16 * h, p.flesh);
  limb(s, [.02 * h, 2.1 * h, -.12 * h], [0, .2 * h, -.1 * h], .15 * h, .1 * h, p.flesh);
  limb(s, [0, 3.9 * h, .2 * h], [.8 * h, 3.3 * h, .32 * h], .23 * h, .15 * h, p.flesh);
  limb(s, [.8 * h, 3.3 * h, .32 * h], [.05 * h, 2.55 * h, .36 * h], .14 * h, .09 * h, p.flesh);
  loft(s, [[3.9 * h, .34 * h, .5 * h], [4.8 * h, .38 * h, .54 * h, -.2 * h], [5.9 * h, .36 * h, .64 * h, -.34 * h], [6.55 * h, .22 * h, .44 * h, -.36 * h]], p.flesh, 10);
  limb(s, [-.34 * h, 6.3 * h, .66 * h], [-.3 * h, 7.0 * h, .95 * h], .13 * h, .1 * h, p.flesh);
  limb(s, [-.3 * h, 7.0 * h, .95 * h], [-.1 * h, 7.8 * h, .8 * h], .1 * h, .07 * h, p.flesh);
  limb(s, [-.34 * h, 6.3 * h, -.66 * h], [.1 * h, 6.0 * h, -1.1 * h], .13 * h, .1 * h, p.flesh);
  limb(s, [.1 * h, 6.0 * h, -1.1 * h], [.5 * h, 6.1 * h, -1.55 * h], .1 * h, .07 * h, p.flesh);
  head(s, [-.34 * h, 7.45 * h, 0], h, p, .08 * h);
  for (const z of [-1, 1]) limb(s, [-.3 * h, 7.6 * h, z * .32 * h], [-.35 * h, 8.05 * h, z * .52 * h], .07 * h, .02 * h, p.flesh, 4);
  limb(s, [-.25 * h, 3.9 * h, 0], [-.7 * h, 3.7 * h, .1 * h], .06 * h, .03 * h, p.flesh, 5);
}

/** An equestrian honorific group: a cuirassed rider on a walking horse, total height H (rider seated about 3.9 heads). */
export function equestrian(s: StatueSink, H: number, p: Paints): void {
  const R = H, h = R * .105, y = .6 * R;
  limb(s, [-.3 * R, .48 * R, 0], [.26 * R, .5 * R, 0], .15 * R, .13 * R, p.metal, 8);
  limb(s, [.26 * R, .5 * R, 0], [.4 * R, .72 * R, 0], .1 * R, .065 * R, p.metal, 6);
  limb(s, [.4 * R, .72 * R, 0], [.56 * R, .6 * R, 0], .065 * R, .035 * R, p.metal, 6);
  for (const [x, z, lift] of [[.2, .07, .06], [.2, -.07, 0], [-.22, .07, 0], [-.22, -.07, .05]] as const) {
    limb(s, [x * R, .4 * R, z * R], [(x + lift) * R, .2 * R, z * R * 1.1], .045 * R, .03 * R, p.metal);
    limb(s, [(x + lift) * R, .2 * R, z * R * 1.1], [(x + lift * 2) * R, .01 * R, z * R * 1.1], .028 * R, .024 * R, p.metal);
  }
  limb(s, [-.3 * R, .5 * R, 0], [-.46 * R, .3 * R, 0], .03 * R, .015 * R, p.metal, 5);
  loft(s, [[y, .22 * h, .46 * h, -.05 * R], [y + 1.4 * h, .3 * h, .5 * h, -.04 * R], [y + 2.6 * h, .34 * h, .6 * h, -.03 * R]], p.metal, 10);
  for (const side of [-1, 1]) limb(s, [-.03 * R, y + .2 * h, side * .5 * h], [.1 * R, y - .4 * h, side * .68 * h], .2 * h, .12 * h, p.flesh);
  limb(s, [-.03 * R, y + 2.4 * h, .55 * h], [.04 * R, y + 1.4 * h, .8 * h], .14 * h, .09 * h, p.flesh);
  limb(s, [-.03 * R, y + 2.4 * h, -.55 * h], [.06 * R, y + 1.6 * h, -.7 * h], .14 * h, .09 * h, p.flesh);
  head(s, [-.03 * R, H - .5 * h, 0], h, p);
}

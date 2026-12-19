// Roman dress of AD 79 for the robot bodies (a skin opts in with `characters.period`; ids in the model's
// roman-period-outfits.ts). Cut data plus the trims the shared garment code does not draw: clavus stripes, bulla,
// leather apron, loincloth belt, greaves, arm and shoulder guards, caligae and the headwear. Every cut and colour is
// RECONSTRUCTED from the general record of Roman dress, not from a single find (see the model file for each basis).
import type { RomanPeriodOutfit } from "@noopolis/model";
import type { Material, MeshSink, Posture } from "./city-mesh.ts";
import type { Cut } from "./robot-garments.ts";
import { shell } from "./robot-body-geometry.ts";

// What a Cut cannot say: trims drawn on top of the tunic.
export interface PeriodTrim {
  // A vertical stripe pair down the front (clavus): the mark of rank.
  clavus?: Material;
  // A leather apron over the front of the tunic.
  apron?: Material;
  // The amulet of a free-born child.
  bulla?: Material;
  // A wide belt worn without a tunic (the gladiator's balteus).
  loinBelt?: Material;
  greaves?: Material;
  // A sleeve of leather and metal on one arm (manica), a plate over one shoulder (galerus).
  armGuard?: Material;
  shoulderGuard?: Material;
  // Hobnailed army sandals with straps up the shin.
  caligae?: boolean;
}

const leather = "#7a4f2e", bronze = "#a9824a", linen = "#efe3c4";
const robe = (top: Material, hem: number, extra: Partial<Cut> = {}): Cut => ({ top, skirt: top, hem, sandals: true, ...extra });

export const periodCuts: Readonly<Record<RomanPeriodOutfit, Cut>> = {
  "tunica-poor": robe("#b9a98a", .27, { belt: "#8a7a5a" }),
  "tunica-citizen": robe("#c4a45a", .24, { belt: leather, period: { clavus: "#7a2f3a" } }),
  "tunica-puer": robe("#e8dfc6", .3, { belt: "#b7a77f", period: { bulla: "#d4af37" } }),
  "tunica-servus": robe("#8d8068", .3, { belt: "#6d6150", sandals: false }),
  "tunica-opifex": robe("#a79877", .28, { belt: leather, period: { apron: "#6a4a2e" } }),
  "tunica-femina": robe("#a8836a", .07, { belt: "#d9c9a0" }),
  "sacerdos-linen": robe("#f4efe2", .07, { long: true }),
  "miles-sagum": robe("#9a4a35", .3, {
    belt: "#3b2a1c", badge: bronze, mantle: "#7e2d26", mantleHem: .3, sandals: false, period: { caligae: true } }),
  histrio: robe("#c0412f", .1, { long: true, belt: "#e3c35a", mantle: "#3f6aa3", mantleHem: .3 }),
  // No tunic: a loincloth (subligaculum) and belt, then the armour of the type.
  "gladiator-thraex": { skirt: "#e5dcc5", hem: .32, period: { loinBelt: leather, greaves: bronze, armGuard: bronze } },
  "gladiator-retiarius": { skirt: "#d9cfb8", hem: .32, period: { loinBelt: leather, shoulderGuard: bronze, armGuard: "#6a4a2e" } },
};

// The front of the clothed body at a height (metres in the chassis frame): tunic shell, then the skirt below the belt.
const front: readonly (readonly [number, number])[] = [[.77, .07], [.725, .128], [.649, .162], [.525, .144], [.47, .114], [.25, .12]];
function frontAt(y: number): number {
  for (let i = 1; i < front.length; i++) {
    const [y0 = 0, x0 = 0] = front[i - 1] ?? [], [y1 = 0, x1 = 0] = front[i] ?? [];
    if (y <= y0 && y >= y1) return x0 + ((x1 - x0) * (y0 - y)) / (y0 - y1);
  }
  return y > .77 ? .07 : .12;
}

// A strip hugging the front of the body between two heights, `z` wide on each side of centre `at`.
function strip(mesh: MeshSink, top: number, bottom: number, at: number, half: number, lift: number, paint: Material): void {
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const y0 = top - ((top - bottom) * i) / steps, y1 = top - ((top - bottom) * (i + 1)) / steps;
    const x0 = frontAt(y0) + lift, x1 = frontAt(y1) + lift;
    mesh.face([[x0, y0, at - half], [x0, y0, at + half], [x1, y1, at + half], [x1, y1, at - half]], paint, 1.02);
  }
}

function worn(mesh: MeshSink, trim: PeriodTrim, cut: Cut, posture: Posture, scale: number): void {
  const standing = posture === "standing";
  if (trim.clavus) for (const side of [-1, 1]) strip(mesh, .745, cut.hem ?? .25, side * .05, .014, .007, trim.clavus);
  if (trim.apron) {
    strip(mesh, .66, .27, 0, .115 * scale, .014, trim.apron);
    for (const side of [-1, 1]) mesh.face([[.06, .78, side * .09], [.06, .78, side * .1], [.15, .66, side * .1], [.15, .66, side * .09]], trim.apron);
  }
  if (trim.bulla) mesh.box(.17, .64, 0, .03, .04, .036, trim.bulla);
  if (trim.loinBelt) shell(mesh, "y", [[-.012, .43, 0, .134, .17 * scale], [-.012, .5, 0, .14, .178 * scale]], trim.loinBelt, 12, .67);
  if (!standing) return;
  if (trim.greaves) for (const side of [-1, 1]) {
    const z = side * .136 * (scale > 1 ? 1.13 : 1);
    shell(mesh, "y", [[.004, .08, z, .08, .076], [0, .2, z, .082, .078], [-.012, .34, z, .09, .086]], trim.greaves, 8, .8);
  }
  // The manica on the right arm hangs from the shoulder over the whole sleeve.
  if (trim.armGuard) {
    const z = (trim.shoulderGuard ? -1 : 1) * (.244 * scale + .025);
    shell(mesh, "y", [[.024, .47, z, .08, .074], [.02, .58, z, .084, .076], [-.004, .67, z, .08, .074]], trim.armGuard, 8, .8);
  }
  if (trim.shoulderGuard) {
    const z = -(.244 * scale + .025);
    shell(mesh, "y", [[-.006, .68, z, .13, .118], [-.016, .76, z, .135, .12]], trim.shoulderGuard, 8, .76);
    mesh.face([[-.02, .76, z * .8], [-.02, .76, z * 1.12], [-.02, .9, z * 1.1], [-.02, .9, z * .86]], trim.shoulderGuard, .9);
  }
}

// Straps and hobnailed soles of the army sandal: soles as sandals, three leather bands up the shin.
function caligae(mesh: MeshSink, posture: Posture, scale: number): void {
  const x = posture === "seated" || posture === "riding" ? .22 : 0;
  for (const side of [-1, 1]) {
    const z = side * .136 * (scale > 1 ? 1.13 : 1);
    shell(mesh, "y", [[x + .04, .04, z, .134, .09], [x + .04, .06, z, .134, .09]], "#3b2a1c", 8, .7);
    for (const y of [.09, .14, .19]) shell(mesh, "y", [[x, y, z, .07, .066], [x, y + .022, z, .07, .066]], leather, 8, .8);
  }
}

/** The trims of a period cut, after the shared garment code has drawn its tunic, cloak and sandals. */
export function drawPeriodTrim(mesh: MeshSink, cut: Cut, posture: Posture, scale: number): void {
  if (!cut.period) return;
  worn(mesh, cut.period, cut, posture, scale);
  if (cut.period.caligae) caligae(mesh, posture, scale);
}

export type PeriodHeadwear = "galea" | "galea-thraex" | "headcloth";

/** Headwear of the period above the visor, around a helmet `width` wide (half width in metres). */
export function drawPeriodHeadwear(mesh: MeshSink, kind: PeriodHeadwear, width: number): void {
  const y = 1.06;
  if (kind === "headcloth") {
    shell(mesh, "y", [[-.012, y, 0, .2, width * 1.04], [-.014, y + .06, 0, .19, width * 1.02], [-.02, y + .095, 0, .15, width * .86]], linen, 12, .6);
    mesh.face([[-.19, y + .02, -width * .9], [-.19, y + .02, width * .9], [-.2, y - .24, width * .8], [-.2, y - .24, -width * .8]], linen, .8);
    return;
  }
  // A bronze helmet: dome, neck guard behind, and for the thraex a tall crest and a brim.
  shell(mesh, "y", [[-.012, y, 0, .205, width * 1.06], [-.012, y + .08, 0, .2, width * 1.08], [-.02, y + .15, 0, .16, width * .9]], bronze, 12, .6);
  mesh.face([[-.17, y + .02, -width], [-.17, y + .02, width], [-.27, y - .1, width * .8], [-.27, y - .1, -width * .8]], bronze, .8);
  if (kind === "galea") {
    mesh.box(-.02, y + .16, 0, .1, .04, .03, "#9a3b2f");
    return;
  }
  mesh.face([[.2, y + .01, -width * .9], [.2, y + .01, width * .9], [.3, y - .02, width * .7], [.3, y - .02, -width * .7]], bronze);
  mesh.box(-.02, y + .15, 0, .26, .07, .028, "#9a3b2f");
}

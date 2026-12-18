// Reusable procedural classical sculpture kit (layout layer: pure CitySolids, zero three.js, zero DOM, no city names).
// Builds lean-vertex standing deities, enthroned cult statues, reclining river gods, equestrian figures, Egyptian
// sphinxes, red-granite obelisks, and gilded quadrigae at true metric scale with material finishes.
import { ancientPaint, type AncientFinish, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientFrame } from "./ancient-frame.ts";
import {
  enthronedStatueFar, equestrianFar, materialKey, queueStatueInstance, riverGodFar, sphinxFar, standingStatueFar,
} from "./ancient-statue-instances.ts";
import { lathe } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

export type StatuePose = "standing" | "armed" | "draped" | "athlete" | "orator" | "janus";
export type StatueAttribute =
  | "none" | "spear" | "shield" | "spear-shield" | "trident" | "lyre" | "patera" | "globe" | "sceptre" | "scroll"
  | "cornucopia-rudder" | "serpent-staff" | "bow";
export type StatueHeadgear = "none" | "helmet" | "diadem" | "radiate" | "modius";

export interface StandingStatueOptions {
  at: Point2; y: number; yaw: number; heightM: number;
  pose?: StatuePose; attribute?: StatueAttribute; headgear?: StatueHeadgear;
  body: Material; drapery?: Material; accent?: Material; pedestalH?: number; pedestalStone?: Material;
}

export interface EnthronedStatueOptions {
  at: Point2; y: number; yaw: number; heightM: number;
  body: Material; drapery?: Material; throne: Material; accent?: Material;
  headgear?: StatueHeadgear; pedestalH?: number; pedestalStone?: Material;
}

export const statuePaint = (finish: AncientFinish, hex: string): Material => ancientPaint(finish, hex);

/** Moulded classical statue pedestal: stepped plinth, inscribed shaft, projecting cornice. */
export function statuePedestal(
  m: CitySolids, at: Point2, y: number, yaw: number, wM: number, dM: number, hM: number, stone: Material, trim: Material = stone,
): number {
  const f = ancientFrame(m, at, y, yaw);
  const baseH = Math.min(0.28, hM * 0.22), capH = Math.min(0.24, hM * 0.18), shaftH = Math.max(0.2, hM - baseH - capH);
  f.box(0, 0, 0, wM * 1.16, dM * 1.16, baseH, trim);
  f.box(0, 0, baseH, wM, dM, shaftH, stone);
  f.box(0, 0, baseH + shaftH, wM * 1.18, dM * 1.18, capH, trim);
  return y + hM / M;
}

/** Standing classical deity or public figure at true metric height (headgear, drapery, contrapposto, attributes). */
export function standingStatue(m: CitySolids, opts: StandingStatueOptions): number {
  const h = opts.heightM, s = h / 2.2;
  const stone = opts.pedestalStone ?? opts.body;
  const baseY = opts.pedestalH ? statuePedestal(m, opts.at, opts.y, opts.yaw, 0.9 * s, 0.9 * s, opts.pedestalH, stone) : opts.y;
  const f = ancientFrame(m, opts.at, baseY, opts.yaw);
  const drape = opts.drapery ?? opts.body;
  const accent = opts.accent ?? opts.body;
  const pose = opts.pose ?? "standing";
  const attr = opts.attribute ?? "none";
  const headTopY = baseY + (2.04 * s + (opts.headgear && opts.headgear !== "none" ? 0.28 * s : 0)) / M;
  const key = `st|${pose}|${attr}|${opts.headgear ?? "none"}|${materialKey(opts.body)}|${materialKey(drape)}|${materialKey(accent)}`;
  if (queueStatueInstance(m, key, opts.at, baseY, opts.yaw, s,
    (t) => { standingStatue(t, { ...opts, at: [0, 0], y: 0, yaw: 0, heightM: 2.2, pedestalH: 0 }); },
    (t) => { standingStatueFar(t, opts.body, drape, stone); },
  )) return headTopY;

  // Plinth under feet.
  f.box(0, 0, 0, 0.62 * s, 0.56 * s, 0.1 * s, stone);
  const footY = 0.1 * s;
  const legH = 0.92 * s, torsoH = 0.64 * s, neckH = 0.11 * s, headH = 0.27 * s;
  const waistY = footY + legH, shoulderY = waistY + torsoH, headY = shoulderY + neckH;

  // Lower body: draped peplos/toga column or contrapposto bare/greaved legs.
  if (pose === "draped" || pose === "orator") {
    const [cx, cz] = f.at(0, 0);
    lathe(m, cx, cz, [
      [0.28 * s / M, baseY + footY / M],
      [0.24 * s / M, baseY + (footY + legH * 0.45) / M],
      [0.21 * s / M, baseY + (footY + legH * 0.85) / M],
      [0.23 * s / M, baseY + (waistY + torsoH * 0.25) / M],
      [0.19 * s / M, baseY + (waistY + torsoH * 0.72) / M],
      [0.24 * s / M, baseY + shoulderY / M],
    ], 10, drape);
    // Sculpted himation mantle overfold wrapped diagonally across waist and left shoulder (statue-fortuna-draped.jpg).
    f.box(0.06 * s, 0.02 * s, waistY - 0.12 * s, 0.24 * s, 0.44 * s, torsoH * 0.62, drape);
    f.box(-0.08 * s, -0.14 * s, waistY + 0.06 * s, 0.14 * s, 0.26 * s, torsoH * 0.88, opts.body);
  } else {
    f.box(0.03 * s, -0.11 * s, footY, 0.15 * s, 0.15 * s, legH, opts.body);
    f.box(-0.04 * s, 0.12 * s, footY, 0.15 * s, 0.15 * s, legH, opts.body);
    if (pose === "armed") {
      // Short pleated military tunic skirt (pteruges) under cuirass.
      f.box(0, 0, waistY - 0.24 * s, 0.34 * s, 0.42 * s, 0.28 * s, drape);
    }
    f.box(0, 0, waistY, 0.28 * s, 0.48 * s, torsoH, pose === "armed" ? drape : opts.body);
  }
  // Cloak drape behind left shoulder on heroic/orator/armed figures.
  if (pose !== "athlete") {
    f.box(-0.14 * s, -0.18 * s, waistY - 0.15 * s, 0.1 * s, 0.22 * s, torsoH + 0.12 * s, drape);
  }

  // Arms: right arm raised for spear/trident/orator/athlete, left arm holding shield/lyre/globe/scroll.
  const rightUp = attr === "spear" || attr === "spear-shield" || attr === "trident" || attr === "sceptre" || pose === "orator";
  if (pose === "athlete") {
    // Apoxyomenos extended arms scraping oil with strigil.
    f.box(0.28 * s, 0.18 * s, shoulderY - 0.18 * s, 0.52 * s, 0.12 * s, 0.12 * s, opts.body);
    f.box(0.24 * s, -0.16 * s, shoulderY - 0.22 * s, 0.46 * s, 0.12 * s, 0.12 * s, opts.body);
  } else {
    f.box(rightUp ? 0.1 * s : 0.06 * s, 0.3 * s, rightUp ? shoulderY - 0.08 * s : shoulderY - 0.48 * s,
      0.13 * s, 0.13 * s, rightUp ? 0.52 * s : 0.48 * s, opts.body);
    f.box(0.08 * s, -0.3 * s, shoulderY - 0.44 * s, 0.13 * s, 0.13 * s, 0.46 * s, opts.body);
  }

  // Neck and head (plus second rear face profile for double-faced Janus).
  const [hx, hz] = f.at(0, 0);
  lathe(m, hx, hz, [
    [0.08 * s / M, baseY + shoulderY / M],
    [0.08 * s / M, baseY + headY / M],
    [0.13 * s / M, baseY + (headY + headH * 0.45) / M],
    [0.11 * s / M, baseY + (headY + headH * 0.85) / M],
    [0.02 * s / M, baseY + (headY + headH) / M],
  ], 8, opts.body);
  if (pose === "janus") {
    f.box(-0.11 * s, 0, headY + 0.04 * s, 0.08 * s, 0.18 * s, 0.2 * s, opts.body);
    f.box(0.11 * s, 0, headY + 0.04 * s, 0.08 * s, 0.18 * s, 0.2 * s, opts.body);
  }

  // Headgear: crested helmet (Mars/Minerva/Bellona/Juno Sospita), diadem, radiate crown (Sol), or modius (Serapis).
  const crownY = headY + headH * 0.82;
  if (opts.headgear === "helmet") {
    f.box(0, 0, crownY, 0.28 * s, 0.22 * s, 0.14 * s, accent);
    f.box(-0.02 * s, 0, crownY + 0.14 * s, 0.36 * s, 0.08 * s, 0.22 * s, accent);
  } else if (opts.headgear === "diadem") {
    f.box(0.05 * s, 0, crownY, 0.16 * s, 0.24 * s, 0.12 * s, accent);
  } else if (opts.headgear === "modius") {
    lathe(m, hx, hz, [[0.1 * s / M, baseY + crownY / M], [0.14 * s / M, baseY + (crownY + 0.22 * s) / M]], 8, accent);
  } else if (opts.headgear === "radiate") {
    for (let i = -2; i <= 2; i++) {
      f.box(0.06 * s, i * 0.07 * s, crownY + 0.06 * s, 0.06 * s, 0.04 * s, 0.24 * s, accent);
    }
  }

  // Attributes: spear, trident, shield, lyre, patera, globe, sceptre, scroll.
  if (attr === "spear" || attr === "spear-shield" || attr === "sceptre") {
    const shaftH = attr === "sceptre" ? h * 0.92 : h * 1.12;
    f.box(0.14 * s, 0.36 * s, footY, 0.055 * s, 0.055 * s, shaftH, accent);
  }
  if (attr === "trident") {
    f.box(0.14 * s, 0.36 * s, footY, 0.06 * s, 0.06 * s, h * 1.05, accent);
    f.box(0.14 * s, 0.36 * s, footY + h * 1.04, 0.06 * s, 0.34 * s, 0.06 * s, accent);
    for (const dv of [-0.14, 0, 0.14]) f.box(0.14 * s, (0.36 + dv) * s, footY + h * 1.08, 0.045 * s, 0.045 * s, 0.26 * s, accent);
  }
  if (attr === "shield" || attr === "spear-shield") {
    f.box(0.08 * s, -0.4 * s, waistY - 0.1 * s, 0.1 * s, 0.62 * s, 0.68 * s, accent);
  }
  if (attr === "lyre") {
    f.box(0.2 * s, -0.34 * s, waistY + 0.14 * s, 0.1 * s, 0.3 * s, 0.42 * s, accent);
    f.box(0.2 * s, -0.34 * s, waistY + 0.52 * s, 0.08 * s, 0.34 * s, 0.06 * s, accent);
  }
  if (attr === "globe") {
    const [gx, gz] = f.at(0.24 * s, -0.32 * s);
    lathe(m, gx, gz, [[0.02 * s / M, baseY + (waistY + 0.16 * s) / M], [0.14 * s / M, baseY + (waistY + 0.28 * s) / M], [0.02 * s / M, baseY + (waistY + 0.4 * s) / M]], 8, accent);
  }
  if (attr === "patera") {
    f.box(0.24 * s, 0.3 * s, waistY + 0.14 * s, 0.22 * s, 0.22 * s, 0.05 * s, accent);
  }
  if (attr === "scroll") {
    f.box(0.18 * s, -0.28 * s, waistY + 0.18 * s, 0.08 * s, 0.24 * s, 0.08 * s, accent);
  }
  if (attr === "cornucopia-rudder") {
    // Fortuna's steering rudder resting on a terrestrial globe in right hand + overflowing horn of plenty in left crook!
    const [gx, gz] = f.at(0.16 * s, 0.34 * s);
    lathe(m, gx, gz, [[0.04 * s / M, baseY + footY / M], [0.16 * s / M, baseY + (footY + 0.16 * s) / M], [0.04 * s / M, baseY + (footY + 0.32 * s) / M]], 8, accent);
    f.box(0.16 * s, 0.34 * s, footY + 0.16 * s, 0.07 * s, 0.24 * s, legH * 0.96, accent);
    const [cx2, cz2] = f.at(0.1 * s, -0.34 * s);
    lathe(m, cx2, cz2, [
      [0.04 * s / M, baseY + (waistY + 0.04 * s) / M], [0.12 * s / M, baseY + (shoulderY - 0.04 * s) / M],
      [0.19 * s / M, baseY + (headY + 0.18 * s) / M], [0.08 * s / M, baseY + (headY + 0.3 * s) / M],
    ], 8, accent);
  }
  if (attr === "serpent-staff") {
    // Asclepius knotted wooden/bronze staff in right hand entwined with rising sacred serpent coils.
    f.box(0.14 * s, 0.36 * s, footY, 0.07 * s, 0.07 * s, h * 0.82, accent);
    for (let c = 0; c < 4; c++) {
      const sy = footY + (0.2 + c * 0.34) * s, side = c % 2 === 0 ? 1 : -1;
      f.box((0.14 + side * 0.055) * s, (0.36 - side * 0.045) * s, sy, 0.12 * s, 0.12 * s, 0.14 * s, accent);
    }
  }
  if (attr === "bow") {
    // Huntress curved bow in left hand and quiver behind right shoulder.
    f.box(0.24 * s, -0.36 * s, waistY - 0.14 * s, 0.06 * s, 0.08 * s, 0.78 * s, accent);
    f.box(0.18 * s, -0.36 * s, waistY + 0.56 * s, 0.16 * s, 0.07 * s, 0.07 * s, accent);
    f.box(0.18 * s, -0.36 * s, waistY - 0.16 * s, 0.16 * s, 0.07 * s, 0.07 * s, accent);
    f.box(-0.18 * s, 0.18 * s, waistY + 0.16 * s, 0.1 * s, 0.12 * s, 0.52 * s, accent);
  }
  return baseY + (headY + headH + (opts.headgear && opts.headgear !== "none" ? 0.28 * s : 0)) / M;
}

/** Monumental enthroned cult statue (Jupiter, Juno Regina, Serapis, Feronia, Divus Hadrianus, seated Cornelia). */
export function enthronedStatue(m: CitySolids, opts: EnthronedStatueOptions): number {
  const h = opts.heightM, s = h / 2.6;
  const stone = opts.pedestalStone ?? opts.throne;
  const baseY = opts.pedestalH ? statuePedestal(m, opts.at, opts.y, opts.yaw, 1.35 * s, 1.4 * s, opts.pedestalH, stone) : opts.y;
  const f = ancientFrame(m, opts.at, baseY, opts.yaw);
  const drape = opts.drapery ?? opts.body;
  const accent = opts.accent ?? opts.body;
  const key = `en|${opts.headgear ?? "none"}|${materialKey(opts.body)}|${materialKey(drape)}|${materialKey(opts.throne)}|${materialKey(accent)}`;
  if (queueStatueInstance(m, key, opts.at, baseY, opts.yaw, s,
    (t) => { enthronedStatue(t, { ...opts, at: [0, 0], y: 0, yaw: 0, heightM: 2.6, pedestalH: 0 }); },
    (t) => { enthronedStatueFar(t, opts.body, drape, opts.throne); },
  )) return baseY + 2.52 * s / M;

  // Carved throne: seat block, high backrest, flanking armrests, footstool.
  f.box(-0.08 * s, 0, 0, 0.92 * s, 1.06 * s, 0.88 * s, opts.throne);
  f.box(-0.46 * s, 0, 0.88 * s, 0.16 * s, 1.06 * s, 1.48 * s, opts.throne);
  for (const side of [-1, 1] as const) {
    f.box(-0.04 * s, side * 0.48 * s, 0.88 * s, 0.88 * s, 0.14 * s, 0.46 * s, opts.throne);
  }
  f.box(0.56 * s, 0, 0, 0.38 * s, 0.72 * s, 0.18 * s, stone);

  // Seated draped lower legs & lap.
  f.box(0.32 * s, 0, 0.18 * s, 0.46 * s, 0.64 * s, 0.76 * s, drape);
  f.box(0.08 * s, 0, 0.78 * s, 0.68 * s, 0.68 * s, 0.28 * s, drape);
  // Seated torso, shoulders, raised sceptre arm & head.
  f.box(-0.08 * s, 0, 1.02 * s, 0.42 * s, 0.64 * s, 0.84 * s, opts.body);
  f.box(0.14 * s, 0.38 * s, 1.18 * s, 0.18 * s, 0.16 * s, 0.74 * s, opts.body);
  f.box(0.24 * s, -0.34 * s, 1.14 * s, 0.42 * s, 0.16 * s, 0.18 * s, opts.body);
  // Tall vertical sceptre in raised right hand & thunderbolt/globe in left.
  f.box(0.24 * s, 0.46 * s, 0.18 * s, 0.065 * s, 0.065 * s, 2.38 * s, accent);
  f.box(0.46 * s, -0.34 * s, 1.2 * s, 0.28 * s, 0.12 * s, 0.12 * s, accent);

  const [hx, hz] = f.at(-0.04 * s, 0);
  const headY = 1.9 * s;
  lathe(m, hx, hz, [
    [0.11 * s / M, baseY + 1.82 * s / M],
    [0.17 * s / M, baseY + (headY + 0.16 * s) / M],
    [0.14 * s / M, baseY + (headY + 0.34 * s) / M],
    [0.02 * s / M, baseY + (headY + 0.4 * s) / M],
  ], 8, opts.body);
  if (opts.headgear === "modius") {
    lathe(m, hx, hz, [[0.13 * s / M, baseY + (headY + 0.34 * s) / M], [0.19 * s / M, baseY + (headY + 0.62 * s) / M]], 8, accent);
  } else if (opts.headgear === "diadem") {
    f.box(0.04 * s, 0, headY + 0.32 * s, 0.2 * s, 0.3 * s, 0.14 * s, accent);
  }
  return baseY + (headY + 0.62 * s) / M;
}

/** Colossal sculpted reclining river god (Nile or Tiber, cf. Vatican Nile): stepped marble plinth, carved wave ledge,
 *  bent draped legs, propped muscular torso, bearded laureate head, ribbed overturned water urn & overflowing cornucopia. */
export function recliningRiverGod(
  m: CitySolids, at: Point2, y: number, yaw: number, lengthM: number, marble: Material, water: Material, accent: Material,
): number {
  const s = lengthM / 3.2;
  const key = `rg|${materialKey(marble)}|${materialKey(water)}|${materialKey(accent)}`;
  if (queueStatueInstance(m, key, at, y, yaw, s,
    (t) => { recliningRiverGod(t, [0, 0], 0, 0, 3.2, marble, water, accent); },
    (t) => { riverGodFar(t, marble, water, accent); },
  )) return y + 2.35 * s / M;
  const f = ancientFrame(m, at, y, yaw);
  // Moulded two-step marble base + carved water-wave plinth + flowing water stream!
  f.box(0, 0, 0, 3.6 * s, 1.65 * s, 0.28 * s, marble);
  f.box(0, 0, 0.28 * s, 3.32 * s, 1.42 * s, 0.42 * s, marble);
  f.box(0, 0.62 * s, 0.32 * s, 3.2 * s, 0.26 * s, 0.36 * s, water);
  const plY = 0.7 * s;
  // Reclining draped lower limbs: extended ankles, bent raised knee, folded mantle over thighs & hips!
  f.box(-1.15 * s, 0.06 * s, plY, 0.85 * s, 0.56 * s, 0.34 * s, marble);
  f.box(-0.48 * s, -0.04 * s, plY, 0.82 * s, 0.68 * s, 0.58 * s, marble);
  f.box(-0.34 * s, 0.14 * s, plY + 0.42 * s, 0.44 * s, 0.32 * s, 0.38 * s, marble);
  f.box(0.12 * s, -0.02 * s, plY, 0.66 * s, 0.68 * s, 0.54 * s, marble);
  // Muscular propped upper torso, chest, broad shoulders & outstretched right arm resting across the thigh.
  f.box(0.56 * s, -0.06 * s, plY + 0.18 * s, 0.58 * s, 0.72 * s, 0.78 * s, marble);
  f.box(0.72 * s, -0.04 * s, plY + 0.72 * s, 0.44 * s, 0.78 * s, 0.32 * s, marble);
  f.box(0.08 * s, 0.32 * s, plY + 0.66 * s, 0.88 * s, 0.18 * s, 0.18 * s, marble);
  // Bent left supporting arm leaning onto the turned marble/gilt water urn & sphinx/she-wolf support!
  f.box(0.98 * s, -0.28 * s, plY + 0.52 * s, 0.46 * s, 0.2 * s, 0.22 * s, marble);
  const [ux, uz] = f.at(1.24 * s, -0.14 * s);
  lathe(m, ux, uz, [
    [0.16 * s / M, y + plY / M],
    [0.34 * s / M, y + (plY + 0.28 * s) / M],
    [0.28 * s / M, y + (plY + 0.52 * s) / M],
    [0.18 * s / M, y + (plY + 0.64 * s) / M],
  ], 10, accent);
  // Pouring turquoise water ribbon spilling from urn mouth into the front basin.
  f.box(1.26 * s, 0.28 * s, plY - 0.12 * s, 0.26 * s, 0.54 * s, 0.24 * s, water);
  // Tall curved horn of plenty (cornucopia) crowned with gilded grain/fruit rising behind the left shoulder!
  const [cx2, cz2] = f.at(0.96 * s, -0.34 * s);
  lathe(m, cx2, cz2, [
    [0.07 * s / M, y + (plY + 0.52 * s) / M],
    [0.16 * s / M, y + (plY + 1.02 * s) / M],
    [0.24 * s / M, y + (plY + 1.42 * s) / M],
    [0.12 * s / M, y + (plY + 1.58 * s) / M],
  ], 8, accent);
  // Bearded classical head with flowing hair & reed crown looking out across the water canal!
  const [hx, hz] = f.at(0.76 * s, 0.02 * s);
  lathe(m, hx, hz, [
    [0.12 * s / M, y + (plY + 0.98 * s) / M],
    [0.21 * s / M, y + (plY + 1.18 * s) / M],
    [0.22 * s / M, y + (plY + 1.38 * s) / M],
    [0.16 * s / M, y + (plY + 1.52 * s) / M],
    [0.04 * s / M, y + (plY + 1.58 * s) / M],
  ], 10, marble);
  // Flowing sculpted beard & reed garland.
  f.box(0.76 * s, 0.18 * s, plY + 0.96 * s, 0.18 * s, 0.16 * s, 0.24 * s, marble);
  f.box(0.76 * s, 0.02 * s, plY + 1.42 * s, 0.32 * s, 0.32 * s, 0.08 * s, accent);
  return y + (plY + 1.65 * s) / M;
}

/** Bronze or marble equestrian statue (horse + armoured rider on inscribed pedestal, e.g. Turma Alexandri). */
export function equestrianStatue(
  m: CitySolids, at: Point2, y: number, yaw: number, scale: number, bronze: Material, pedestalStone: Material,
): number {
  const baseY = statuePedestal(m, at, y, yaw, 2.3 * scale, 1.15 * scale, 1.2 * scale, pedestalStone);
  const key = `eq|${materialKey(bronze)}`;
  if (queueStatueInstance(m, key, at, baseY, yaw, scale,
    (t) => { equestrianStatue(t, [0, 0], 0, 0, 1, bronze, pedestalStone); },
    (t) => { equestrianFar(t, bronze); },
  )) return baseY + 2.6 * scale / M;
  const f = ancientFrame(m, at, baseY, yaw);
  const s = scale;
  // Horse legs, barrel, arched neck, head and tail.
  for (const [lu, lv] of [[-0.62, -0.22], [-0.62, 0.22], [0.58, -0.22], [0.68, 0.22]] as const) {
    f.box(lu * s, lv * s, 0, 0.16 * s, 0.16 * s, 0.96 * s, bronze);
  }
  f.box(0, 0, 0.92 * s, 1.68 * s, 0.56 * s, 0.58 * s, bronze);
  f.box(0.72 * s, 0, 1.38 * s, 0.36 * s, 0.3 * s, 0.68 * s, bronze);
  f.box(0.96 * s, 0, 1.82 * s, 0.44 * s, 0.24 * s, 0.26 * s, bronze);
  f.box(-0.92 * s, 0, 0.66 * s, 0.14 * s, 0.16 * s, 0.72 * s, bronze);
  // Rider torso, raised arm, head and lance.
  f.box(-0.04 * s, 0, 1.46 * s, 0.34 * s, 0.44 * s, 0.72 * s, bronze);
  f.box(0.06 * s, 0, 2.18 * s, 0.22 * s, 0.22 * s, 0.26 * s, bronze);
  f.box(0.28 * s, 0.28 * s, 1.82 * s, 0.48 * s, 0.12 * s, 0.12 * s, bronze);
  f.box(0.46 * s, 0.32 * s, 1.25 * s, 0.05 * s, 0.05 * s, 1.7 * s, bronze);
  return baseY + 2.6 * s / M;
}

/** Couchant Egyptian sphinx or sacred lion lining an Isiac dromos. */
export function egyptianSphinx(m: CitySolids, at: Point2, y: number, yaw: number, lengthM: number, stone: Material, base: Material): number {
  const s = lengthM / 2.2;
  const key = `sx|${materialKey(stone)}|${materialKey(base)}`;
  if (queueStatueInstance(m, key, at, y, yaw, s,
    (t) => { egyptianSphinx(t, [0, 0], 0, 0, 2.2, stone, base); },
    (t) => { sphinxFar(t, stone, base); },
  )) return y + 1.82 * s / M;
  const f = ancientFrame(m, at, y, yaw);
  f.box(0, 0, 0, 2.4 * s, 1.05 * s, 0.62 * s, base);
  f.box(-0.22 * s, 0, 0.62 * s, 1.45 * s, 0.72 * s, 0.62 * s, stone);
  for (const side of [-1, 1] as const) f.box(0.68 * s, side * 0.22 * s, 0.62 * s, 0.68 * s, 0.2 * s, 0.22 * s, stone);
  // Upright chest, nemes headdress and royal head.
  f.box(0.36 * s, 0, 0.96 * s, 0.56 * s, 0.64 * s, 0.68 * s, stone);
  f.box(0.44 * s, 0, 1.42 * s, 0.38 * s, 0.44 * s, 0.36 * s, stone);
  return y + 1.82 * s / M;
}

/** Monolithic tapering Egyptian red-granite obelisk on stepped pedestal with gilded bronze pyramidion & globe. */
export function egyptianObelisk(
  m: CitySolids, at: Point2, y: number, yaw: number, shaftHeightM: number, granite: Material, pedestalStone: Material, gold: Material,
  globe = false,
): number {
  const baseW = Math.max(1.1, shaftHeightM * 0.115);
  const pedH = Math.max(1.8, shaftHeightM * 0.24);
  const topY = statuePedestal(m, at, y, yaw, baseW * 1.65, baseW * 1.65, pedH, pedestalStone);
  const f = ancientFrame(m, at, topY, yaw);
  // Four bronze corner astragals supporting the monolith.
  for (const su of [-1, 1] as const) for (const sv of [-1, 1] as const) {
    f.box(su * baseW * 0.38, sv * baseW * 0.38, 0, baseW * 0.22, baseW * 0.22, 0.28, gold);
  }
  const s0 = 0.28, pyrH = baseW * 1.15, shaftTop = s0 + shaftHeightM - pyrH;
  const r0 = baseW * 0.5, r1 = baseW * 0.32;
  const pt = (u: number, v: number, h: number): [number, number, number] => {
    const [x, z] = f.at(u, v);
    return [x, topY + h / M, z];
  };
  const corners0 = [[-r0, -r0], [r0, -r0], [r0, r0], [-r0, r0]] as const;
  const corners1 = [[-r1, -r1], [r1, -r1], [r1, r1], [-r1, r1]] as const;
  const apex = pt(0, 0, s0 + shaftHeightM);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const [u0, v0] = corners0[i]!, [u1, v1] = corners0[j]!;
    const [tu0, tv0] = corners1[i]!, [tu1, tv1] = corners1[j]!;
    const light = 0.82 + 0.15 * ((i % 2) ? 0.6 : 1);
    m.face([pt(u0, v0, s0), pt(u1, v1, s0), pt(tu1, tv1, shaftTop), pt(tu0, tv0, shaftTop)], granite, light);
    m.face([pt(tu0, tv0, shaftTop), pt(tu1, tv1, shaftTop), apex], gold, light);
  }
  if (globe) {
    const [gx, gz] = f.at(0, 0);
    const gBase = topY + (s0 + shaftHeightM) / M;
    lathe(m, gx, gz, [[0.06 / M, gBase], [0.42 / M, gBase + 0.42 / M], [0.04 / M, gBase + 0.84 / M]], 8, gold);
    return gBase + 0.88 / M;
  }
  return topY + (s0 + shaftHeightM) / M;
}

/** Articulated gilded bronze four-horse quadriga + chariot car + charioteer for triumphal arches, temples & mausolea. */
export function ancientQuadriga(m: CitySolids, at: Point2, y: number, yaw: number, scale: number, bronze: Material): number {
  const f = ancientFrame(m, at, y, yaw);
  const s = scale;
  f.box(-0.65 * s, 0, 0, 1.35 * s, 2.0 * s, 1.6 * s, bronze);
  f.box(-0.75 * s, 0, 1.55 * s, 0.45 * s, 0.52 * s, 1.15 * s, bronze);
  for (const offset of [-1.5, -0.5, 0.5, 1.5]) {
    const v = offset * 0.68 * s;
    f.box(0.8 * s, v, 0, 1.55 * s, 0.44 * s, 1.5 * s, bronze);
    f.box(1.42 * s, v, 1.2 * s, 0.48 * s, 0.36 * s, 0.9 * s, bronze);
  }
  return y + 2.75 * s / M;
}

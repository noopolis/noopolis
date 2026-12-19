// Low-poly clothes over a robot body, drawn in the chassis' own frame (metres, +X forward, Y up) for each posture,
// so the walking stride, breath and wrist motion that bend the chassis bend its clothes too: hems below the hips
// swing with the legs, sleeves with the arms. Clothes never cover the visor; headwear sits above it.
import type { OutfitId } from "@noopolis/model";
import type { Material, MeshSink, Posture } from "./city-mesh.ts";
import type { Point } from "../layout/index.ts";
import { shell } from "./robot-body-geometry.ts";
import { drawPeriodHeadwear, drawPeriodTrim, periodCuts, type PeriodHeadwear, type PeriodTrim } from "./robot-garments-period.ts";

// What one outfit wears. Colours are the cloth's own; clothes are not tinted by the robot's enamel.
export interface Cut {
  // Upper body: a close shirt or tunic, and whether its sleeves reach the wrist.
  top?: Material;
  long?: boolean;
  // Below the waist: a hem at this height (knee .24, ankle .07) for tunics, robes and gowns, or trousers.
  skirt?: Material;
  hem?: number;
  trousers?: Material;
  // Trousers cut above the knee.
  shorts?: boolean;
  belt?: Material;
  // A toga's sash from the left shoulder across the chest, a drape over the left arm and an optional border.
  toga?: Material;
  border?: Material;
  // A mantle over the shoulders and back (palla, cloak), falling to this height.
  mantle?: Material;
  mantleHem?: number;
  // A shirt front and tie, a collar band, a badge.
  shirt?: Material;
  tie?: Material;
  collar?: Material;
  badge?: Material;
  sandals?: boolean;
  bucket?: boolean;
  // Trims of Roman dress of the period (robot-garments-period.ts).
  period?: PeriodTrim;
}

const leather = "#7a4f2e", linen = "#efe3c4", wool = "#e9e1cc";
const cuts: Readonly<Record<OutfitId, Cut>> = {
  plain: {},
  casual: { top: "#5f8fa6", trousers: "#3f5671" },
  "police-uniform": { top: "#2f4566", long: true, trousers: "#26354f", belt: "#1d232b", badge: "#e3c35a" },
  suit: { top: "#3a4048", long: true, trousers: "#33383f", shirt: "#f1efe8", tie: "#8c2f3a" },
  "judge-robe": { top: "#1f2226", long: true, skirt: "#1f2226", hem: .07, collar: "#f4f1ea" },
  tunic: { top: "#c9a874", skirt: "#c9a874", hem: .25, belt: leather, sandals: true },
  toga: { top: linen, skirt: wool, hem: .08, toga: wool, sandals: true },
  "toga-praetexta": { top: linen, skirt: wool, hem: .08, toga: wool, border: "#6b2a68", sandals: true },
  "magistrate-toga": { top: "#d8cdb2", long: true, skirt: wool, hem: .07, toga: "#f3eddd", border: "#8e2b2b", sandals: true },
  "stola-palla": { top: "#b5644e", skirt: "#b5644e", hem: .06, belt: "#d9b260", mantle: "#d8b993", mantleHem: .42, sandals: true },
  "worker-cloak": { top: "#9b8a6a", skirt: "#9b8a6a", hem: .27, belt: leather, mantle: "#6f5a43", mantleHem: .3, sandals: true },
  "vigiles-kit": { top: "#9e3b2f", skirt: "#9e3b2f", hem: .27, belt: leather, sandals: true, bucket: true },
  chiton: { top: "#d9c8a5", skirt: "#d9c8a5", hem: .24, belt: leather, sandals: true },
  himation: { top: linen, skirt: "#e8dec8", hem: .09, toga: "#f1e8d3", sandals: true },
  "archon-himation": { top: linen, skirt: "#ebe2ce", hem: .08, toga: "#f5efe0", border: "#3d5e87", sandals: true },
  "dikastes-cloak": { top: "#d6c5a3", long: true, skirt: "#e6dbc4", hem: .08, toga: "#efe6d0", border: "#9c3c2f", sandals: true },
  peplos: { top: "#c46b4b", skirt: "#c46b4b", hem: .06, belt: "#d6ae5a", mantle: "#dfc49a", mantleHem: .44, sandals: true },
  exomis: { top: "#9c8767", skirt: "#9c8767", hem: .28, belt: leather, mantle: "#735f47", mantleHem: .34, sandals: true },
  "scythian-archer": { top: "#a94433", long: true, trousers: "#8c5c3e", belt: leather, badge: "#d9b45a" },
  ...periodCuts,
};

// The headwear of an outfit, drawn with the helmet so it turns with the head: a cap, a laurel wreath or a period piece.
export type Headwear = "cap" | "wreath" | PeriodHeadwear;
const headwear: Partial<Record<OutfitId, Headwear>> = {
  "police-uniform": "cap", "toga-praetexta": "wreath", "archon-himation": "wreath",
  "tunica-femina": "headcloth", "miles-sagum": "galea", "gladiator-thraex": "galea-thraex",
};
export const outfitHeadwear = (outfit: OutfitId | undefined): Headwear | undefined => outfit && headwear[outfit];

const quad = (mesh: MeshSink, points: Point[], paint: Material, light = 1): void => mesh.face(points, paint, light);
const seatedPose = (posture: Posture): boolean => posture === "seated" || posture === "riding";

function torso(mesh: MeshSink, cut: Cut, trim: number): void {
  if (!cut.top) return;
  if (cut.toga) {
    // Drape ancient tunic shell clearly outside the GLB robot's rounded-box torso so corners never poke through.
    shell(mesh, "y", [
      [-.004, .44, 0, .188, .212 * trim], [-.002, .525, 0, .196, .222 * trim],
      [0, .649, 0, .198, .226 * trim], [-.004, .725, 0, .192, .222 * trim], [-.006, .775, 0, .125, .165 * trim],
    ], cut.top, 12, .5);
  } else {
    shell(mesh, "y", [
      [-.014, .44, 0, .128, .162 * trim], [-.008, .525, 0, .152, .19 * trim],
      [-.006, .649, 0, .168, .214 * trim], [-.014, .725, 0, .142, .2 * trim], [-.01, .77, 0, .085, .14 * trim],
    ], cut.top, 12, .67);
  }
  const front = .168;
  if (cut.shirt) quad(mesh, [[front + .004, .76, -.045], [front + .004, .76, .045], [front + .004, .58, 0]], cut.shirt);
  if (cut.tie) quad(mesh, [[front + .008, .74, -.014], [front + .008, .74, .014], [front + .008, .52, .012], [front + .008, .5, 0],
    [front + .008, .52, -.012]], cut.tie);
  if (cut.collar) for (const side of [-1, 1])
    quad(mesh, [[front - .04, .77, side * .02], [front - .04, .77, side * .1], [front + .006, .66, side * .045], [front + .006, .62, side * .01]],
      cut.collar);
  if (cut.badge) mesh.box(front - .006, .66, -.09 * trim, .02, .04, .035, cut.badge);
  if (cut.belt) shell(mesh, "y", [[-.012, .455, 0, .132, .168 * trim], [-.012, .49, 0, .138, .174 * trim]], cut.belt, 12, .67);
}

// Sleeves follow the chassis' arms: hanging for standing, reaching forward for the other poses.
function sleeves(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  if (!cut.top) return;
  for (const side of [-1, 1]) {
    const z = side * (.244 * trim + .025);
    shell(mesh, "y", [[-.006, .64, z, .078, .072], [-.016, .69, z, .108, .104], [-.016, .74, z, .102, .095]], cut.top, 8, .76);
    if (!cut.long) continue;
    if (posture === "standing") shell(mesh, "y", [[.022, .47, z, .07, .064], [.018, .58, z, .074, .066], [-.006, .66, z, .07, .064]],
      cut.top, 8, .8);
    else {
      const elbow = posture === "riding" ? .493 : .625;
      shell(mesh, "x", [[-.02, .69, z, .066, .064], [.12, elbow, z * .94, .064, .062], [.3, elbow + .06, z * .9, .07, .066]], cut.top, 8, .84);
    }
  }
}

function standingLower(mesh: MeshSink, cut: Cut, trim: number): void {
  if (cut.skirt) {
    const hem = cut.hem ?? .25, flare = 1 + (.44 - hem) * .55;
    const waistRx = cut.toga ? .19 : .13, waistX = cut.toga ? -.004 : -.016;
    const waistRz = cut.toga ? .212 * trim : .19 * trim;
    const midRx = cut.toga ? Math.max(.192, .13 * (1 + flare) / 2) : .13 * (1 + flare) / 2;
    const hemRx = cut.toga ? Math.max(.196, .125 * flare) : .125 * flare;
    shell(mesh, "y", [
      [waistX, hem, 0, hemRx, .19 * flare * trim], [waistX, (hem + .46) / 2, 0, midRx, waistRz],
      [waistX, .47, 0, waistRx, waistRz],
    ], cut.skirt, 12, cut.toga ? .5 : .7);
  }
  if (cut.trousers) for (const side of [-1, 1]) {
    const z = side * .136 * (trim > 1 ? 1.13 : 1);
    shell(mesh, "y", cut.shorts ? [[.002, .3, z, .074, .072], [-.022, .43, z, .088, .086]]
      : [[.004, .1, z, .068, .064], [0, .26, z, .072, .07], [-.022, .43, z, .088, .086]], cut.trousers, 8, .8);
  }
}

function seatedLower(mesh: MeshSink, cut: Cut, trim: number): void {
  const cloth = cut.skirt ?? cut.trousers;
  if (!cloth) return;
  if (cut.trousers) for (const side of [-1, 1]) {
    const z = side * .136 * (trim > 1 ? 1.13 : 1);
    shell(mesh, "x", [[-.04, .43, z, .08, .074], [.1, .41, z, .078, .068], [.235, .37, z, .068, .066]], cut.trousers, 8, .82);
    if (!cut.shorts) shell(mesh, "y", [[.23, .11, z, .066, .064], [.214, .35, z, .068, .066]], cut.trousers, 8, .75);
    return;
  }
  // A skirt folds over the lap and falls from the knees.
  const hem = cut.hem ?? .25, w = .23 * trim;
  shell(mesh, "y", [[-.018, .4, 0, .14, .19 * trim], [-.016, .5, 0, .14, .18 * trim]], cloth, 12, .7);
  quad(mesh, [[-.05, .47, -w], [-.05, .47, w], [.27, .44, w], [.27, .44, -w]], cloth, 1.02);
  quad(mesh, [[.27, .44, -w], [.27, .44, w], [.29, hem, w * 1.05], [.29, hem, -w * 1.05]], cloth, .86);
  for (const side of [-1, 1])
    quad(mesh, [[-.05, .47, side * w], [.27, .44, side * w], [.29, hem, side * w * 1.05], [.05, .38, side * w]], cloth, .74);
}

// A toga: a broad curved sash from the left shoulder down across the chest and back to the right hip,
// clearing both the tunic and GLB chassis cleanly, plus a drape hanging over the left arm.
function toga(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  if (!cut.toga) return;
  const zl = -.19 * trim, zr = .185 * trim;
  const drapeX = (sign: number, z: number, extra = 0): number => {
    const u = Math.min(1, Math.abs(z) / (.226 * trim));
    // Follow the squircle tunic outside both the GLB chassis corners and tunic (+/-0.198).
    const r = .208 - .012 * u * u + extra;
    return sign * r;
  };
  for (const sign of [1, -1] as const) {
    const light = sign > 0 ? .84 : .72;
    const topL = zl - .01, topR = zl + .1, botL = zr - .04, botR = zr + .01;
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const zA0 = topL + (botL - topL) * t0, zB0 = topR + (botR - topR) * t0;
      const zA1 = topL + (botL - topL) * t1, zB1 = topR + (botR - topR) * t1;
      const yA0 = .75 - .31 * t0, yB0 = .75 - .25 * t0;
      const yA1 = .75 - .31 * t1, yB1 = .75 - .25 * t1;
      quad(mesh, [
        [drapeX(sign, zA0), yA0, zA0], [drapeX(sign, zB0), yB0, zB0],
        [drapeX(sign, zB1), yB1, zB1], [drapeX(sign, zA1), yA1, zA1],
      ], cut.toga, light);
      if (cut.border) {
        const bA0 = zB0 - .035, bA1 = zB1 - .035;
        quad(mesh, [
          [drapeX(sign, bA0, .003), yB0 - .005, bA0], [drapeX(sign, zB0, .003), yB0 + .004, zB0],
          [drapeX(sign, zB1, .003), yB1 + .004, zB1], [drapeX(sign, bA1, .003), yB1 - .005, bA1],
        ], cut.border, light);
      }
    }
  }
  // Over the left shoulder; on a standing body the fold hangs down the arm and swings with it.
  shell(mesh, "y", [[0, .7, zl - .04, .14, .065], [0, .775, zl - .02, .125, .06]], cut.toga, 8, .76);
  if (posture === "standing") {
    const z = zl - .085;
    quad(mesh, [[-.08, .74, z], [.09, .74, z], [.11, .36, z - .02], [-.06, .34, z - .02]], cut.toga, .78);
    if (cut.border) quad(mesh, [[.09, .74, z - .002], [.11, .74, z - .002], [.13, .36, z - .022], [.11, .36, z - .022]], cut.border, .78);
  }
}

function mantle(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  if (!cut.mantle) return;
  shell(mesh, "y", [[-.03, .64, 0, .19, .26 * trim], [-.025, .74, 0, .17, .25 * trim], [-.015, .8, 0, .1, .17 * trim]],
    cut.mantle, 12, .7);
  const hem = seatedPose(posture) ? Math.max(.4, cut.mantleHem ?? .3) : cut.mantleHem ?? .3, w = .25 * trim, back = -.2;
  quad(mesh, [[back + .03, .74, -w], [back + .03, .74, w], [back - .02, hem, w * 1.05], [back - .02, hem, -w * 1.05]], cut.mantle, .72);
}

function sandals(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  if (!cut.sandals) return;
  const x = seatedPose(posture) ? .22 : 0;
  for (const side of [-1, 1]) {
    const z = side * .136 * (trim > 1 ? 1.13 : 1);
    for (const y of [.04, .085]) shell(mesh, "y", [[x + .04, y, z, .132, .088], [x + .04, y + .014, z, .132, .088]], leather, 8, .7);
    shell(mesh, "y", [[x, .1, z, .062, .06], [x, .135, z, .064, .062]], leather, 8, .75);
  }
}

function bucket(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  if (!cut.bucket || posture !== "standing") return;
  const z = .244 * trim + .025;
  shell(mesh, "y", [[.04, .2, z, .05, .05], [.04, .34, z, .065, .065]], leather, 8, .9);
  mesh.box(.04, .34, z, .012, .06, .11, "#3b2a1c");
}

/** An outfit's cut without its top or its lower garment, where a worn garment takes their place. */
export function eraCut(outfit: OutfitId, withoutTop: boolean, withoutLower: boolean): Cut {
  const cut = { ...cuts[outfit] };
  if (withoutTop) for (const key of ["top", "long", "shirt", "tie", "collar", "badge", "belt"] as const) delete cut[key];
  if (withoutLower) for (const key of ["skirt", "hem", "trousers", "shorts"] as const) delete cut[key];
  return cut;
}

/** The clothes of an outfit for one posture, in the chassis' frame. `trim` is the chassis' width factor. */
export const drawGarment = (mesh: MeshSink, outfit: OutfitId, posture: Posture, trim: number): void => drawCut(mesh, cuts[outfit], posture, trim);

/** The clothes of a cut for one posture, in the chassis' frame. */
export function drawCut(mesh: MeshSink, cut: Cut, posture: Posture, trim: number): void {
  torso(mesh, cut, trim);
  sleeves(mesh, cut, posture, trim);
  if (seatedPose(posture)) seatedLower(mesh, cut, trim);
  else standingLower(mesh, cut, trim);
  toga(mesh, cut, posture, trim);
  mantle(mesh, cut, posture, trim);
  sandals(mesh, cut, posture, trim);
  bucket(mesh, cut, posture, trim);
  drawPeriodTrim(mesh, cut, posture, trim);
}

/** Headwear above the visor, around a helmet `width` wide (half width in metres). */
export function drawHeadwear(mesh: MeshSink, kind: Headwear, width: number): void {
  if (kind !== "cap" && kind !== "wreath") return drawPeriodHeadwear(mesh, kind, width);
  const y = 1.06;
  if (kind === "cap") {
    shell(mesh, "y", [[-.012, y, 0, .2, width * 1.04], [-.012, y + .07, 0, .2, width * 1.06], [-.02, y + .1, 0, .17, width * .9]],
      "#26354f", 12, .6);
    quad(mesh, [[.15, y + .005, -width * .8], [.15, y + .005, width * .8], [.27, y - .02, width * .6], [.27, y - .02, -width * .6]], "#1d232b");
    mesh.box(.19, y + .04, 0, .02, .035, .05, "#e3c35a");
    return;
  }
  // A laurel wreath: leaves in a ring above the visor, open at the brow.
  const leaves = 14;
  for (let i = 0; i < leaves; i++) {
    const a = Math.PI * .22 + (Math.PI * 1.56 * i) / (leaves - 1);
    const x = -.01 + Math.cos(a) * .19, z = Math.sin(a) * width * 1.07;
    mesh.box(x, y - .01 + (i % 2) * .012, z, .05, .03, .03, i % 2 ? "#5d8b45" : "#77a55a", a);
  }
}

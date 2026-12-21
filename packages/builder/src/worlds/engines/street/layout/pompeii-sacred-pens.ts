// Pen adapters that let one set of record figures draw into a plan MetreFrame, the Isis context or a landmark exterior.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { LandmarkFrame } from "./city-landmark-kit.ts";
import type { FigMat, FigurePen } from "./pompeii-sacred-figures.ts";
import { ISIS_MAT, type IsisCtx } from "./pompeii-landmark-isis-parts.ts";
import { MAT, type MetreFrame } from "./pompeii-sacred-civic-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

/** Flat finishes shared by every pen: glass eyes, hollow sockets and the tint of reconstructed (not excavated) bronze. */
const EYE_GLASS = "#f2efe4";
const EYE_HOLLOW = "#26221e";
const LOST_RESTORED = "#9c978a";

const FRAME_MATS: Record<FigMat, Material> = {
  marble: MAT.marble, marbleShade: MAT.marbleShade, bronze: MAT.bronze, gold: MAT.gold, terracotta: MAT.terracotta,
  plaster: MAT.plaster, tuff: MAT.tuff, timber: MAT.timber, eyeGlass: EYE_GLASS, eyeHollow: EYE_HOLLOW, lostRestored: LOST_RESTORED,
};

const ISIS_MATS: Record<FigMat, Material> = {
  marble: ISIS_MAT.marble, marbleShade: ISIS_MAT.marbleShade, bronze: ISIS_MAT.bronze, gold: ISIS_MAT.gold,
  terracotta: ISIS_MAT.terracotta, plaster: ISIS_MAT.stuccoWhite, tuff: ISIS_MAT.tuff, timber: ISIS_MAT.timber,
  eyeGlass: EYE_GLASS, eyeHollow: EYE_HOLLOW, lostRestored: LOST_RESTORED,
};

const LANDMARK_COLOURS: Record<FigMat, string> = {
  marble: C.marble, marbleShade: C.marbleShade, bronze: C.bronze, gold: C.gold, terracotta: C.terracotta,
  plaster: C.plaster, tuff: C.tuff, timber: C.timber, eyeGlass: EYE_GLASS, eyeHollow: EYE_HOLLOW, lostRestored: LOST_RESTORED,
};

export const framePen = (f: MetreFrame): FigurePen => ({
  box: (u, v, z, l, w, h, mat) => f.box(u, v, z, l, w, h, FRAME_MATS[mat]),
});

export const isisPen = (ctx: IsisCtx): FigurePen => ({
  box: (u, v, z, l, w, h, mat) => ctx.box(u, z, v, l, h, w, ISIS_MATS[mat]),
});

/** Exterior pen: metre offsets from a landmark-frame centre (cu, cv), heights above `baseY` scene units. */
export const landmarkPen = (m: CitySolids, f: LandmarkFrame, cu: number, cv: number, baseY: number): FigurePen => ({
  box: (u, v, z, l, w, h, mat) => {
    const [x, zz] = f.at(cu + u / M, cv + v / M);
    m.box(x, baseY + z / M, zz, l / M, h / M, w / M, LANDMARK_COLOURS[mat], f.yaw);
  },
});

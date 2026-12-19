// Procedural statue silhouettes for the Pompeii sacred records. Pure geometry through a small pen interface:
// callers adapt a MetreFrame, the Isis context or the landmark exterior. Zero three.js. Shapes are reconstructions
// of the record's pose, never of lost detail: no attribute is drawn that the record does not support.
import type { SacredFigureSpec } from "./pompeii-sacred-records.ts";

/** Named finishes a figure may use. Adapters map each to a period material. */
export type FigMat =
  | "marble" | "marbleShade" | "bronze" | "gold" | "terracotta" | "plaster" | "tuff"
  | "eyeGlass" | "eyeHollow" | "lostRestored" | "timber";

/** Axis-aligned box primitive in metres in the caller's local (u, v, up) frame. */
export interface FigurePen {
  box(u: number, v: number, z: number, lenU: number, widV: number, h: number, mat: FigMat): void;
}

/** Which local axis the statue front looks along. */
export type Facing = "+u" | "-u" | "+v" | "-v";

/** Re-expresses a figure drawn facing forward (x) with lateral y into the caller frame. */
function oriented(pen: FigurePen, u: number, v: number, facing: Facing) {
  const sign = facing.startsWith("-") ? -1 : 1;
  const alongU = facing.endsWith("u");
  return (fx: number, fy: number, z: number, len: number, wid: number, h: number, mat: FigMat): void => {
    if (alongU) pen.box(u + sign * fx, v + sign * fy, z, len, wid, h, mat);
    else pen.box(u - sign * fy, v + sign * fx, z, wid, len, h, mat);
  };
}

type Put = ReturnType<typeof oriented>;

function head(put: Put, spec: SacredFigureSpec, z: number, s: number, fx = 0): void {
  const hh = 0.24 * s;
  put(fx, 0, z, 0.19 * s, 0.17 * s, hh, spec.tint === "terracotta" ? "terracotta" : "marble");
  if (spec.faceless) {
    // The priestess face was sawed off in antiquity: a flat blank plane, no features.
    put(fx + 0.1 * s, 0, z + 0.02 * s, 0.01, 0.15 * s, hh * 0.8, "lostRestored");
    return;
  }
  if (spec.eyes) {
    const eye: FigMat = spec.eyes === "attested" ? "eyeGlass" : "eyeHollow";
    for (const side of [-1, 1] as const) put(fx + 0.1 * s, side * 0.04 * s, z + hh * 0.55, 0.015, 0.03 * s, 0.025 * s, eye);
  }
}

function body(put: Put, spec: SacredFigureSpec, s: number, mat: FigMat, opts: { sheath?: boolean; lowerMat?: FigMat } = {}): void {
  const lower = opts.lowerMat ?? mat;
  const w = opts.sheath ? 0.3 : 0.46;
  put(0, 0, 0, w * s, 0.4 * s, 0.86 * s, lower);
  put(0, 0, 0.86 * s, 0.34 * s, 0.4 * s, 0.5 * s, mat);
  put(0, 0, 1.3 * s, 0.26 * s, 0.56 * s, 0.1 * s, mat);
  put(0, 0, 1.4 * s, 0.14 * s, 0.14 * s, 0.1 * s, mat);
  head(put, spec, 1.5 * s, s);
}

function archer(put: Put, spec: SacredFigureSpec, s: number): void {
  // Bronze archer in contrapposto: weight on the right leg, left arm out holding a bow, right arm drawn back.
  const partial = spec.survives === "upper";
  const lowerMat: FigMat = partial ? "lostRestored" : "bronze";
  put(0, 0.1 * s, 0, 0.26 * s, 0.22 * s, 0.82 * s, lowerMat);
  put(0.1 * s, -0.1 * s, 0, 0.26 * s, 0.22 * s, 0.76 * s, lowerMat);
  put(0, 0, 0.82 * s, 0.32 * s, 0.4 * s, 0.14 * s, lowerMat);
  put(0, 0, 0.94 * s, 0.3 * s, 0.38 * s, 0.5 * s, "bronze");
  put(0, 0, 1.4 * s, 0.22 * s, 0.5 * s, 0.1 * s, "bronze");
  put(0.28 * s, -0.3 * s, 1.34 * s, 0.5 * s, 0.1 * s, 0.1 * s, "bronze");
  put(0.52 * s, -0.3 * s, 0.9 * s, 0.04 * s, 0.04 * s, 0.9 * s, "timber");
  put(-0.2 * s, 0.34 * s, 1.18 * s, 0.1 * s, 0.1 * s, 0.26 * s, "bronze");
  head(put, spec, 1.5 * s, s);
}

function herm(put: Put, s: number): void {
  put(0, 0, 0, 0.3 * s, 0.3 * s, 1.15 * s, "marble");
  put(0, 0, 1.15 * s, 0.34 * s, 0.34 * s, 0.1 * s, "marbleShade");
  put(0, 0, 1.25 * s, 0.22 * s, 0.2 * s, 0.3 * s, "marble");
}

function seated(put: Put, spec: SacredFigureSpec, s: number): void {
  put(-0.15 * s, 0, 0, 0.7 * s, 0.7 * s, 0.5 * s, "marbleShade");
  put(-0.45 * s, 0, 0.5 * s, 0.12 * s, 0.7 * s, 0.8 * s, "marbleShade");
  put(0, 0, 0.5 * s, 0.5 * s, 0.5 * s, 0.4 * s, "marble");
  put(0, 0, 0.9 * s, 0.34 * s, 0.4 * s, 0.5 * s, "marble");
  put(0, 0, 1.4 * s, 0.14 * s, 0.14 * s, 0.1 * s, "marble");
  head(put, spec, 1.5 * s, s * 0.9);
  put(0.2 * s, 0.4 * s, 0.6 * s, 0.05 * s, 0.05 * s, 1.5 * s, "gold");
}

function equestrian(put: Put, s: number): void {
  put(0, 0, 0.7 * s, 1.5 * s, 0.5 * s, 0.5 * s, "bronze");
  for (const [dx, dy] of [[-0.5, -0.16], [-0.5, 0.16], [0.5, -0.16], [0.5, 0.16]] as const) {
    put(dx * s, dy * s, 0, 0.14 * s, 0.14 * s, 0.72 * s, "bronze");
  }
  put(0.82 * s, 0, 1.0 * s, 0.3 * s, 0.2 * s, 0.4 * s, "bronze");
  put(1.0 * s, 0, 1.2 * s, 0.34 * s, 0.17 * s, 0.2 * s, "bronze");
  put(0, 0, 1.2 * s, 0.26 * s, 0.34 * s, 0.5 * s, "bronze");
  put(0, 0, 1.7 * s, 0.14 * s, 0.14 * s, 0.1 * s, "bronze");
  put(0, 0, 1.8 * s, 0.17 * s, 0.15 * s, 0.22 * s, "bronze");
}

function standing(put: Put, spec: SacredFigureSpec, s: number): void {
  const mat: FigMat = spec.tint === "terracotta" ? "terracotta" : "marble";
  switch (spec.type) {
    case "isis-archaic": {
      // Archaizing Isis: tight sheath, arms at the sides, a tall disc headdress. Marble with gilded hair.
      body(put, spec, s, "marble", { sheath: true });
      put(0, 0, 1.74 * s, 0.22 * s, 0.22 * s, 0.1 * s, "gold");
      return;
    }
    case "venus-anadyomene": {
      // Venus wringing her hair: both arms raised to the head, bare torso, drapery at the hips.
      put(0, 0, 0, 0.34 * s, 0.34 * s, 0.7 * s, "marbleShade");
      put(0, 0, 0.7 * s, 0.3 * s, 0.34 * s, 0.6 * s, "marble");
      put(0, 0, 1.3 * s, 0.22 * s, 0.4 * s, 0.1 * s, "marble");
      for (const side of [-1, 1] as const) put(0, side * 0.22 * s, 1.3 * s, 0.09 * s, 0.09 * s, 0.4 * s, "marble");
      head(put, spec, 1.5 * s, s);
      put(-0.06 * s, 0, 1.52 * s, 0.1 * s, 0.3 * s, 0.1 * s, "gold");
      return;
    }
    case "child-god": {
      // Harpocrates: small boy, finger raised to the lips. No further attribute is recorded.
      body(put, spec, s, "marble", { sheath: true });
      put(0.12 * s, 0.1 * s, 1.35 * s, 0.05 * s, 0.05 * s, 0.22 * s, "marble");
      return;
    }
    case "dionysus": {
      // Bacchus with a bunch of grapes in the raised hand and a bronze cup (kantharos). Leaning, wreathed.
      body(put, spec, s, "marble");
      put(0.1 * s, 0.28 * s, 1.1 * s, 0.1 * s, 0.1 * s, 0.4 * s, "marble");
      put(0.1 * s, 0.28 * s, 1.5 * s, 0.12 * s, 0.12 * s, 0.14 * s, "bronze");
      put(0, 0, 1.72 * s, 0.22 * s, 0.2 * s, 0.05 * s, "gold");
      return;
    }
    case "toga-portrait": {
      body(put, spec, s, mat);
      put(0.1 * s, -0.12 * s, 0.86 * s, 0.1 * s, 0.34 * s, 0.5 * s, "marbleShade");
      return;
    }
    default:
      body(put, spec, s, mat);
  }
}

/**
 * Draws one record figure with its feet at (u, v, z). Height comes from the record spec; the pedestal is the
 * caller's job, so `z` is the top of the base. `pedestalM` in the spec is the recorded base height the caller uses.
 */
export function drawSacredFigure(pen: FigurePen, spec: SacredFigureSpec, u: number, v: number, z: number, facing: Facing): void {
  const put: Put = oriented({ box: (uu, vv, zz, l, w, h, m) => pen.box(uu, vv, z + zz, l, w, h, m) }, u, v, facing);
  const s = spec.heightM / 1.8;
  switch (spec.type) {
    case "archer": return archer(put, spec, s);
    case "herm": return herm(put, s);
    case "seated-god": return seated(put, spec, s);
    case "equestrian": return equestrian(put, s);
    default: return standing(put, spec, s);
  }
}

// Small solid-building helpers for the Large Theatre kit. They emit plain faces through a `Place` mapper, so the same
// drawing serves the exterior (map coordinates) and the cutaway interior (the place's local coordinates).
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { THEATRE_ORG_U, THEATRE_ORG_V, type Place, type TheatreFrame } from "./pompeii-theatre-frame.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

/** What every part of the kit draws into. */
export interface TheatreCtx {
  readonly m: CitySolids;
  readonly P: Place;
  readonly fr: TheatreFrame;
}

/** Frame point at drum radius `r` (units) and angle `a`, pushed `w` units along the tangent (counter-clockwise). */
export const frameAt = (r: number, a: number, w = 0): Point2 => [
  THEATRE_ORG_U + Math.cos(a) * r - Math.sin(a) * w,
  THEATRE_ORG_V + Math.sin(a) * r + Math.cos(a) * w,
];

/** A tread: horizontal quad between two radii and two angles. */
export function tread(c: TheatreCtx, r0: number, r1: number, a0: number, a1: number, y: number, col: Material, light = 1): void {
  const p = (r: number, a: number): Point3 => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };
  c.m.face([p(r0, a0), p(r1, a0), p(r1, a1), p(r0, a1)], col, light);
}

/** A riser or wall: vertical quad on one radius between two angles and two heights. */
export function wallArc(c: TheatreCtx, r: number, a0: number, a1: number, y0: number, y1: number, col: Material, light = 0.8): void {
  const p = (a: number, y: number): Point3 => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };
  c.m.face([p(a0, y0), p(a1, y0), p(a1, y1), p(a0, y1)], col, light);
}

/** A vertical quad on one angle between two radii: a cheek, a jamb or an end wall. */
export function wallRadial(c: TheatreCtx, a: number, r0: number, r1: number, y0: number, y1: number, col: Material, light = 0.72): void {
  const p = (r: number, y: number): Point3 => { const [su, sv] = frameAt(r, a); return c.P(su, sv, y); };
  c.m.face([p(r0, y0), p(r1, y0), p(r1, y1), p(r0, y1)], col, light);
}

/** A block centred at radius `r` and angle `a`, `dR` deep along the radius and `dW` wide along the tangent; no bottom. */
export function blockAt(c: TheatreCtx, r: number, a: number, dR: number, dW: number, y0: number, y1: number, col: Material): void {
  const q = (dr: number, dw: number, y: number): Point3 => { const [su, sv] = frameAt(r + dr, a, dw); return c.P(su, sv, y); };
  const r0 = -dR / 2, r1 = dR / 2, w0 = -dW / 2, w1 = dW / 2;
  c.m.face([q(r0, w0, y1), q(r1, w0, y1), q(r1, w1, y1), q(r0, w1, y1)], col, 1);
  c.m.face([q(r0, w0, y0), q(r1, w0, y0), q(r1, w0, y1), q(r0, w0, y1)], col, 0.72);
  c.m.face([q(r0, w1, y0), q(r1, w1, y0), q(r1, w1, y1), q(r0, w1, y1)], col, 0.8);
  c.m.face([q(r0, w0, y0), q(r0, w1, y0), q(r0, w1, y1), q(r0, w0, y1)], col, 0.68);
  c.m.face([q(r1, w0, y0), q(r1, w1, y0), q(r1, w1, y1), q(r1, w0, y1)], col, 0.9);
}

/** An upright box on frame axes: `w` along u, `d` along v, from height `y0` to `y1`; no bottom. */
export function boxFrame(c: TheatreCtx, su: number, sv: number, w: number, d: number, y0: number, y1: number, col: Material): void {
  const q = (du: number, dv: number, y: number): Point3 => c.P(su + du, sv + dv, y);
  const a = -w / 2, b = w / 2, e = -d / 2, f = d / 2;
  c.m.face([q(a, e, y1), q(b, e, y1), q(b, f, y1), q(a, f, y1)], col, 1);
  c.m.face([q(a, e, y0), q(b, e, y0), q(b, e, y1), q(a, e, y1)], col, 0.7);
  c.m.face([q(a, f, y0), q(b, f, y0), q(b, f, y1), q(a, f, y1)], col, 0.86);
  c.m.face([q(a, e, y0), q(a, f, y0), q(a, f, y1), q(a, e, y1)], col, 0.74);
  c.m.face([q(b, e, y0), q(b, f, y0), q(b, f, y1), q(b, e, y1)], col, 0.9);
}

/** Splits an angle span at `step` radians at most. */
export function arcSteps(a0: number, a1: number, step = 0.2): number[] {
  const n = Math.max(1, Math.ceil((a1 - a0) / step));
  return Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n);
}

export interface ArchDoor {
  /** Angle of the door centre and half width in units (radius `r`). */
  readonly a: number;
  readonly half: number;
  /** Height of the straight jambs above the sill, units. */
  readonly spring: number;
  /** Height of the sill above the wall foot: the wall under it stays closed. */
  readonly sill?: number;
}

/**
 * One curved wall of radius `r` from angle `a0` to `a1`, `y0` to `top`, with round-arched doors cut through it.
 * Each door has straight jambs up to `spring` and a semicircular head of its half width.
 */
export function archedWall(c: TheatreCtx, r: number, a0: number, a1: number, y0: number, top: number, doors: readonly ArchDoor[], col: Material, light: number): void {
  const sorted = [...doors].sort((p, q) => p.a - q.a);
  let a = a0;
  for (const d of sorted) {
    const ga = d.half / r, from = d.a - ga, to = d.a + ga, sill = d.sill ?? 0, base = y0 + sill;
    if (sill > 0) wallArc(c, r, from, to, y0, base, col, light);
    if (from > a) for (const [s0, s1] of pairs(arcSteps(a, from))) wallArc(c, r, s0, s1, y0, top, col, light);
    // Round the head: vertical strips from the arch line up to the wall top.
    const steps = 8;
    const pt = (ang: number, y: number): Point3 => { const [su, sv] = frameAt(r, ang); return c.P(su, sv, y); };
    for (let k = 0; k < steps; k++) {
      const t0 = Math.PI * (k / steps), t1 = Math.PI * ((k + 1) / steps);
      const x0 = d.a - Math.cos(t0) * ga, x1 = d.a - Math.cos(t1) * ga;
      const h0 = base + d.spring + Math.sin(t0) * d.half, h1 = base + d.spring + Math.sin(t1) * d.half;
      c.m.face([pt(x0, h0), pt(x1, h1), pt(x1, top), pt(x0, top)], col, light);
    }
    a = to;
  }
  if (a1 > a) for (const [s0, s1] of pairs(arcSteps(a, a1))) wallArc(c, r, s0, s1, y0, top, col, light);
}

/** Consecutive pairs of an array. */
export function pairs(list: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < list.length; i++) out.push([list[i]!, list[i + 1]!]);
  return out;
}

export interface ThickWallMaterials {
  readonly outer: Material;
  readonly inner: Material;
  readonly reveal: Material;
  readonly cap?: Material;
  readonly sill?: Material;
  readonly outerLight?: number;
  readonly innerLight?: number;
}

/**
 * Curved masonry wall with real radial thickness (`rIn` to `rOut`), outer and inner faces, round-arched openings
 * with radial jamb reveals, curved barrel-arch soffits, stone sills, optional top coping cap and end closures.
 */
export function thickArchedWall(
  c: TheatreCtx,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
  y0: number,
  top: number,
  doors: readonly ArchDoor[],
  mats: ThickWallMaterials,
  opts: { readonly capTop?: boolean; readonly closeEnds?: boolean; readonly step?: number } = {},
): void {
  const outL = mats.outerLight ?? 0.84, inL = mats.innerLight ?? 0.78, step = opts.step ?? 0.2;
  const sorted = [...doors].sort((p, q) => p.a - q.a);
  const pt = (r: number, ang: number, y: number): Point3 => { const [su, sv] = frameAt(r, ang); return c.P(su, sv, y); };
  const solidSpan = (from: number, to: number): void => {
    for (const [s0, s1] of pairs(arcSteps(from, to, step))) {
      wallArc(c, rOut, s0, s1, y0, top, mats.outer, outL);
      wallArc(c, rIn, s0, s1, y0, top, mats.inner, inL);
      if (opts.capTop && mats.cap) tread(c, rIn, rOut, s0, s1, top, mats.cap, 0.94);
    }
  };
  let a = a0;
  for (const d of sorted) {
    const rRef = (rIn + rOut) / 2, ga = d.half / rRef;
    const from = Math.max(a0, d.a - ga), to = Math.min(a1, d.a + ga);
    const sill = d.sill ?? 0, base = y0 + sill, springY = base + d.spring;
    if (from > a) solidSpan(a, from);
    // Wall below sill, plus stone threshold sill cap.
    if (sill > 0) {
      for (const [s0, s1] of pairs(arcSteps(from, to, step))) {
        wallArc(c, rOut, s0, s1, y0, base, mats.outer, outL);
        wallArc(c, rIn, s0, s1, y0, base, mats.inner, inL);
      }
    }
    tread(c, rIn, rOut, from, to, base, mats.sill ?? mats.cap ?? mats.reveal, 0.9);
    // Left and right radial jamb reveals.
    wallRadial(c, from, rIn, rOut, base, springY, mats.reveal, 0.74);
    wallRadial(c, to, rIn, rOut, base, springY, mats.reveal, 0.78);
    // Semicircular arch head on outer and inner faces, plus curved barrel-arch soffit and optional top cap.
    const steps = 8;
    for (let k = 0; k < steps; k++) {
      const t0 = Math.PI * (k / steps), t1 = Math.PI * ((k + 1) / steps);
      const x0 = d.a - Math.cos(t0) * ga, x1 = d.a - Math.cos(t1) * ga;
      const h0 = springY + Math.sin(t0) * d.half, h1 = springY + Math.sin(t1) * d.half;
      c.m.face([pt(rOut, x0, h0), pt(rOut, x1, h1), pt(rOut, x1, top), pt(rOut, x0, top)], mats.outer, outL);
      c.m.face([pt(rIn, x0, h0), pt(rIn, x1, h1), pt(rIn, x1, top), pt(rIn, x0, top)], mats.inner, inL);
      c.m.face([pt(rIn, x0, h0), pt(rOut, x0, h0), pt(rOut, x1, h1), pt(rIn, x1, h1)], mats.reveal, 0.72 + 0.1 * Math.sin((t0 + t1) / 2));
      if (opts.capTop && mats.cap) tread(c, rIn, rOut, x0, x1, top, mats.cap, 0.94);
    }
    a = to;
  }
  if (a1 > a) solidSpan(a, a1);
  if (opts.closeEnds) {
    wallRadial(c, a0, rIn, rOut, y0, top, mats.reveal, 0.78);
    wallRadial(c, a1, rIn, rOut, y0, top, mats.reveal, 0.78);
  }
}

/** A curved solid masonry band or cornice ring (`rIn` to `rOut`) segmented cleanly along `arcSteps`. */
export function thickArcBand(
  c: TheatreCtx,
  rIn: number,
  rOut: number,
  a0: number,
  a1: number,
  y0: number,
  y1: number,
  faceMat: Material,
  capMat: Material = faceMat,
  opts: { readonly capTop?: boolean; readonly capBottom?: boolean; readonly innerFace?: boolean; readonly closeEnds?: boolean; readonly step?: number } = {},
): void {
  const step = opts.step ?? 0.2;
  for (const [s0, s1] of pairs(arcSteps(a0, a1, step))) {
    wallArc(c, rOut, s0, s1, y0, y1, faceMat, 0.9);
    if (opts.innerFace) wallArc(c, rIn, s0, s1, y0, y1, faceMat, 0.78);
    if (opts.capTop !== false) tread(c, rIn, rOut, s0, s1, y1, capMat, 0.95);
    if (opts.capBottom) tread(c, rIn, rOut, s0, s1, y0, faceMat, 0.68);
  }
  if (opts.closeEnds) {
    wallRadial(c, a0, rIn, rOut, y0, y1, faceMat, 0.78);
    wallRadial(c, a1, rIn, rOut, y0, y1, faceMat, 0.78);
  }
}

/** A solid rectangular wall segment in theatre frame coordinates (`su0..su1`, `sv0..sv1`, `y0..y1`) with a cap. */
export function frameWall(
  c: TheatreCtx,
  su0: number,
  su1: number,
  sv0: number,
  sv1: number,
  y0: number,
  y1: number,
  sideMat: Material,
  capMat: Material = sideMat,
  opts: { readonly capBottom?: boolean; readonly light?: number } = {},
): void {
  const q = (su: number, sv: number, y: number): Point3 => c.P(su, sv, y);
  const base = opts.light ?? 1;
  c.m.face([q(su0, sv0, y1), q(su1, sv0, y1), q(su1, sv1, y1), q(su0, sv1, y1)], capMat, 0.96 * base);
  if (opts.capBottom) c.m.face([q(su0, sv0, y0), q(su1, sv0, y0), q(su1, sv1, y0), q(su0, sv1, y0)], sideMat, 0.65 * base);
  c.m.face([q(su0, sv0, y0), q(su1, sv0, y0), q(su1, sv0, y1), q(su0, sv0, y1)], sideMat, 0.72 * base);
  c.m.face([q(su0, sv1, y0), q(su1, sv1, y0), q(su1, sv1, y1), q(su0, sv1, y1)], sideMat, 0.86 * base);
  c.m.face([q(su0, sv0, y0), q(su0, sv1, y0), q(su0, sv1, y1), q(su0, sv0, y1)], sideMat, 0.76 * base);
  c.m.face([q(su1, sv0, y0), q(su1, sv1, y0), q(su1, sv1, y1), q(su1, sv0, y1)], sideMat, 0.88 * base);
}

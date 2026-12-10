// A walkable glass dome of the kind modern parliaments and museums crown their halls with: steel ribs and rings, a
// pair of spiral ramps climbing its inside to a viewing platform, and a mirrored cone hanging through its middle that
// throws daylight down into the hall below. Shape only; each landmark gives its measures and colours.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import type { Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;

export interface GlassDome {
  x: number;
  z: number;
  // Its base and crown heights and its radius at the base.
  base: number;
  apex: number;
  radius: number;
  // Vertical ribs and horizontal rings of its steel frame.
  ribs: number;
  rings: number;
  // Spiral ramps along its inside: how many, how long each walk is, how wide they are and how high they end.
  ramps?: { count: number; length: number; width: number; top: number } | undefined;
  // A mirrored cone hanging through the middle: its radius at the foot and the head, from `foot` up to `head`.
  cone?: { foot: number; head: number; footRadius: number; headRadius: number; facets: number; tiers: number } | undefined;
  steel: Material;
  ramp: Material;
  mirror: readonly [string, string];
}

/** The dome's radius at a height fraction `t` (0 at its base, 1 at its crown): a flattened half ellipse. */
export const domeRadius = (dome: GlassDome, t: number): number => dome.radius * Math.cos(Math.min(1, t) * Math.PI * .44);

const domePoint = (dome: GlassDome, t: number, a: number): Point3 => {
  const r = domeRadius(dome, t), y = dome.base + (dome.apex - dome.base) * Math.sin(t * Math.PI * .5);
  return [dome.x + r * Math.cos(a), y, dome.z + r * Math.sin(a)];
};

/** Draws the dome: frame, ramps, viewing platform and cone. */
export function glassDome(m: CitySolids, dome: GlassDome): void {
  const { ribs, rings } = dome;
  for (let i = 0; i < ribs; i++) {
    const a = i * TAU / ribs, w = .1, nx = -Math.sin(a) * w, nz = Math.cos(a) * w;
    for (let j = 0; j < rings; j++) {
      const [x0, y0, z0] = domePoint(dome, j / rings, a), [x1, y1, z1] = domePoint(dome, (j + 1) / rings, a);
      m.face([[x0 - nx, y0, z0 - nz], [x0 + nx, y0, z0 + nz], [x1 + nx, y1, z1 + nz], [x1 - nx, y1, z1 - nz]], dome.steel, facing([Math.cos(a), Math.sin(a)]));
    }
  }
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i < ribs; i++) {
      const p0 = domePoint(dome, j / rings, i * TAU / ribs), p1 = domePoint(dome, j / rings, (i + 1) * TAU / ribs);
      m.face([[p0[0], p0[1] - .06, p0[2]], [p1[0], p1[1] - .06, p1[2]], [p1[0], p1[1] + .06, p1[2]], [p0[0], p0[1] + .06, p0[2]]], dome.steel, .82);
    }
  }
  if (dome.ramps) ramps(m, dome, dome.ramps);
  if (dome.cone) cone(m, dome, dome.cone);
}

// Each ramp climbs from the base to its top hugging the glass, the ramps evenly apart round the dome, with a parapet
// on their open side; a ring platform joins them at the top.
function ramps(m: CitySolids, dome: GlassDome, { count, length, width, top }: NonNullable<GlassDome["ramps"]>): void {
  const rise = top - dome.base;
  const tAt = (y: number): number => Math.asin(Math.min(1, Math.max(0, (y - dome.base) / (dome.apex - dome.base)))) / (Math.PI * .5);
  const outer = (y: number): number => domeRadius(dome, tAt(y)) - .25;
  // How many turns walk the ramp's length along its middle line.
  const walked = (turns: number): number => {
    let sum = 0;
    for (let s = 0; s < 64; s++) {
      const y = dome.base + rise * (s + .5) / 64;
      sum += Math.hypot((outer(y) - width / 2) * turns * TAU / 64, rise / 64);
    }
    return sum;
  };
  let lo = 0, hi = 8;
  for (let i = 0; i < 30; i++) [lo, hi] = walked((lo + hi) / 2) < length ? [(lo + hi) / 2, hi] : [lo, (lo + hi) / 2];
  const turns = lo, steps = Math.ceil(turns * 40);
  for (let k = 0; k < count; k++) {
    const phase = k * TAU / count;
    for (let s = 0; s < steps; s++) {
      const a0 = phase + s / steps * turns * TAU, a1 = phase + (s + 1) / steps * turns * TAU;
      const y0 = dome.base + rise * s / steps, y1 = dome.base + rise * (s + 1) / steps;
      const r0 = outer(y0), r1 = outer(y1);
      const at = (r: number, a: number, y: number): Point3 => [dome.x + r * Math.cos(a), y, dome.z + r * Math.sin(a)];
      m.face([at(r0, a0, y0), at(r1, a1, y1), at(r1 - width, a1, y1), at(r0 - width, a0, y0)], dome.ramp);
      m.face([at(r0 - width, a0, y0 - .14), at(r1 - width, a1, y1 - .14), at(r1 - width, a1, y1 + .42), at(r0 - width, a0, y0 + .42)],
        dome.steel, facing([-Math.cos(a0), -Math.sin(a0)]));
    }
  }
  const r = domeRadius(dome, tAt(top)) - .2;
  for (let i = 0; i < 24; i++) {
    const a0 = i * TAU / 24, a1 = (i + 1) * TAU / 24;
    const at = (rr: number, a: number): Point3 => [dome.x + rr * Math.cos(a), top, dome.z + rr * Math.sin(a)];
    m.face([at(r, a0), at(r, a1), at(r - width, a1), at(r - width, a0)], dome.ramp);
  }
}

// Mirror facets in tiers round a cone widening upward; it glows after dusk as the dome's lantern.
function cone(m: CitySolids, dome: GlassDome, { foot, head, footRadius, headRadius, facets, tiers }: NonNullable<GlassDome["cone"]>): void {
  for (let t = 0; t < tiers; t++) {
    const y0 = foot + (head - foot) * t / tiers, y1 = foot + (head - foot) * (t + 1) / tiers;
    const r0 = footRadius + (headRadius - footRadius) * t / tiers, r1 = footRadius + (headRadius - footRadius) * (t + 1) / tiers;
    for (let i = 0; i < facets; i++) {
      const a0 = i * TAU / facets, a1 = (i + 1) * TAU / facets;
      const at = (r: number, a: number, y: number): Point3 => [dome.x + r * Math.cos(a), y, dome.z + r * Math.sin(a)];
      const glass = illuminated(dome.mirror[(i + t) % 2]!, true);
      m.face([at(r0, a0, y0), at(r0, a1, y0), at(r1, a1, y1), at(r1, a0, y1)], glass, facing([Math.cos(a0), Math.sin(a0)]) + .1);
    }
  }
}

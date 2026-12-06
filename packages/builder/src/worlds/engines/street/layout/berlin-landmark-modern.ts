// Berlin Hauptbahnhof (Meinhard von Gerkan / gmp, 2006). Berliner Fernsehturm lives in berlin-landmark-fernsehturm.ts.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { clipRing, earClip, inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { edgesOf } from "./amsterdam-landmark-kit.ts";
import { metres } from "./berlin-landmark-civic.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y, RAILWAY_PLATFORM_Y } from "./city-map-levels.ts";
import { ringCentre } from "./city-map-plane.ts";
import { BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const HAUPTBAHNHOF_TOP = metres(46);

const DB_BLUE = "#172957";
const GRANITE = "#d5d0c6";
const GRANITE_SIDE = "#968f83";

// One arched steel rib and purlin frame for an open barrel vault along direction `u`, spanning across `v`.
function openVault(
  m: CitySolids, u: Point2, v: Point2, fromU: number, toU: number, midV: number, halfV: number,
  eave: number, crown: number, ribCount: number,
): void {
  const steps = 10, yaw = Math.atan2(u[1], u[0]), lenU = toU - fromU;
  const pt = (a: number, s: number): Point3 => {
    const b = midV + s * halfV;
    return [u[0] * a + v[0] * b, eave + (crown - eave) * Math.sqrt(Math.max(0, 1 - s * s)), u[1] * a + v[1] * b];
  };
  for (let k = 0; k <= ribCount; k++) {
    const a = fromU + lenU * k / ribCount, hw = metres(.28);
    for (let i = 0; i < steps; i++) {
      const s0 = -1 + 2 * i / steps, s1 = -1 + 2 * (i + 1) / steps;
      const p0 = pt(a - hw, s0), p1 = pt(a + hw, s0), p2 = pt(a + hw, s1), p3 = pt(a - hw, s1);
      m.face([p0, p1, p2, p3], P.steel, .95);
    }
  }
  for (const s of [-.85, -.55, -.28, 0, .28, .55, .85]) {
    const p0 = pt(fromU, s - .014), p1 = pt(toU, s - .014), p2 = pt(toU, s + .014), p3 = pt(fromU, s + .014);
    m.face([p0, p1, p2, p3], P.steelDark, .88);
  }
  // Low glazed eaves along the outer flanks only so the vault overhead stays open to trains below.
  for (const [s0, s1] of [[-1, -.82], [.82, 1]] as const) {
    const p0 = pt(fromU, s0), p1 = pt(toU, s0), p2 = pt(toU, s1), p3 = pt(fromU, s1);
    m.face([p0, p1, p2, p3], P.glassDome, .9);
  }
  for (const s of [-1, 1]) {
    const [bx, by, bz] = pt((fromU + toU) / 2, s);
    m.box(bx, by - .3, bz, lenU, .45, .45, P.steel, yaw);
    for (let k = 0; k <= ribCount; k += 2) {
      const [cx, , cz] = pt(fromU + lenU * k / ribCount, s);
      m.box(cx, 0, cz, .3, by, .3, P.steelDark, yaw);
    }
  }
}

/** Berlin Hauptbahnhof: open crossing tubular barrel vault, two 46m Buegelbauten brackets and granite platforms. */
export function drawHauptbahnhof(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], { u, v, lo, hi } = orientedBox(outer);
  const midU = (lo[0] + hi[0]) / 2, midV = (lo[1] + hi[1]) / 2, yawU = Math.atan2(u[1], u[0]);
  const toWorld = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const platY = Math.max(.2, RAILWAY_PLATFORM_Y - GROUND_Y);

  // Mapped elevated Stadtbahn granite platforms with dark DB blue signage inside the station box.
  const clipBounds: [number, number, number, number] = [b.box[0] - .5, b.box[1] + .5, b.box[2] - .5, b.box[3] + .5];
  for (const cover of map.cover) {
    if (cover.kind !== "platform" || ringArea(cover.rings[0] ?? []) < 50) continue;
    const clipped = clipRing(cover.rings[0] ?? [], clipBounds);
    if (clipped.length < 3 || ringArea(clipped) < 10) continue;
    for (const tri of earClip(clipped)) m.face(tri.map(([x, z]): Point3 => [x, platY, z]), GRANITE, .96);
    for (const e of edgesOf(clipped, .5)) m.face([[e.a[0], 0, e.a[1]], [e.b[0], 0, e.b[1]], [e.b[0], platY, e.b[1]], [e.a[0], platY, e.a[1]]], GRANITE_SIDE);
    const [sx, sz] = ringCentre(clipped), pob = orientedBox(clipped), pyaw = Math.atan2(pob.u[1], pob.u[0]);
    m.box(sx, platY, sz, .12, metres(2.8), .12, P.steelDark);
    m.box(sx, platY + metres(2.6), sz, Math.min(metres(8), (pob.hi[0] - pob.lo[0]) * .35), metres(.85), metres(.4), DB_BLUE, pyaw);
  }

  // Open E-W barrel vault high over the Stadtbahn tracks and crossing N-S transverse vault.
  const vaultFromU = lo[0] + metres(16), vaultToU = hi[0] - metres(16);
  openVault(m, u, v, vaultFromU, vaultToU, midV, Math.min((hi[1] - lo[1]) * .3, metres(26)), metres(12), metres(24), 16);
  openVault(m, v, u, lo[1] + metres(10), hi[1] - metres(10), midU, metres(16), metres(12), metres(23), 9);

  // Two transverse 46m steel-and-glass Buegelbauten office bracket slabs spanning north-south.
  const slabThick = metres(14), spanV = Math.min(hi[1] - lo[1] - metres(18), metres(74)), pierOff = spanV * .44;
  for (const side of [-1, 1]) {
    const s = midU + side * metres(44);
    for (const end of [-1, 1]) {
      const [px, pz] = toWorld(s, midV + end * pierOff);
      m.box(px, 0, pz, slabThick, HAUPTBAHNHOF_TOP, metres(9), P.glass, yawU);
      m.box(px, HAUPTBAHNHOF_TOP - .35, pz, slabThick + .2, .35, metres(9.2), P.steel, yawU);
    }
    const [bx, bz] = toWorld(s, midV);
    m.box(bx, metres(25), bz, slabThick, HAUPTBAHNHOF_TOP - metres(25), spanV, P.glass, yawU);
    for (const h of [25, 30, 35, 40, 45.5]) {
      m.box(bx, metres(h), bz, slabThick + .24, metres(.65), spanV + .24, P.steel, yawU);
    }
    for (let k = -3; k <= 3; k++) {
      const [wx, wz] = toWorld(s, midV + k * spanV * .13);
      m.box(wx, metres(32), wz, slabThick + .16, metres(1.4), metres(3.2), illuminated(P.lampWarm, true), yawU);
    }
  }
  void inFootprint;
  return HAUPTBAHNHOF_TOP;
}

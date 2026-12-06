// Tour Eiffel (Gustave Eiffel, Maurice Koechlin, Emile Nouguier, Stephen Sauvestre, 1889):
// 330 m wrought-iron lattice tower on the Champ de Mars with four curved lattice legs on masonry pedestals,
// four decorative arches, three visitable platforms (57.6 m, 115.7 m, 276.1 m), brun Tour Eiffel graded
// brown-bronze paint, warm golden night illumination, hourly 5-minute strobe sparkle, rotating summit beacon,
// and multi-stop lifts with Simfile service capacity enforcement.
import { citySolids, illuminated, selfLit, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { centreOf, lathe } from "./amsterdam-landmark-kit.ts";
import type { LandmarkNightEffect, MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  EIFFEL_FLOOR1_Y, EIFFEL_FLOOR2_Y, EIFFEL_LIFTS, EIFFEL_LIFT_CAPACITY, EIFFEL_LIFT_SECONDS, EIFFEL_SUMMIT_Y,
  eiffelFixtures, eiffelSpareRoom,
} from "./paris-landmark-eiffel-interior.ts";
import { EIFFEL_TOWER_LOOK as LOOK } from "./skin-paris-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export { EIFFEL_FLOOR1_Y, EIFFEL_FLOOR2_Y, EIFFEL_LIFT_CAPACITY, EIFFEL_LIFT_SECONDS, EIFFEL_SUMMIT_Y, eiffelFixtures };

const metres = (m: number): number => m / CITY_UNIT;
export const EIFFEL_TOP = metres(330);

const BASE_BRONZE = LOOK.brick;
const MID_BRONZE = LOOK.lead;
const TOP_BRONZE = LOOK.trim;
const DARK_BRONZE = LOOK.slate;
const SPARKLE_WHITE = "#fff9e8";
const BEACON_BEAM = "#eef6ff";
const BEACON_RED = "#e2352c";

interface TowerFrame {
  cx: number;
  cz: number;
  u: Point2;
  v: Point2;
  yaw: number;
  at: (su: number, y: number, sv: number) => Point3;
}

function towerFrame(b: MapBuilding): TowerFrame {
  const ring = b.rings[0] ?? [];
  const ob = orientedBox(ring);
  const u: Point2 = ob.u;
  const v: Point2 = [-u[1], u[0]];
  const [cx, cz] = ring.length >= 3 ? centreOf(ring) : b.centre;
  const yaw = Math.atan2(u[1], u[0]);
  const at = (su: number, y: number, sv: number): Point3 => [
    cx + u[0] * su + v[0] * sv,
    y,
    cz + u[1] * su + v[1] * sv,
  ];
  return { cx, cz, u, v, yaw, at };
}

// Draws a three-sided 3D lattice strut between two world points so ironwork reads crisp while keeping face count lean.
function strut(m: CitySolids, a: Point3, b: Point3, half: number, color: Material): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const horiz = Math.hypot(dx, dz);
  const rx = horiz > 1e-4 ? (-dz / horiz) * half : half;
  const rz = horiz > 1e-4 ? (dx / horiz) * half : 0;
  const ux = horiz > 1e-4 ? (-dy * dx) / (len * horiz) * half : 0;
  const uy = horiz > 1e-4 ? (horiz / len) * half : 0;
  const uz = horiz > 1e-4 ? (-dy * dz) / (len * horiz) * half : half;
  const off = (p: Point3, s1: number, s2: number): Point3 => [p[0] + s1 * rx + s2 * ux, p[1] + s2 * uy, p[2] + s1 * rz + s2 * uz];
  const a0 = off(a, 0, 1.1), a1 = off(a, -1, -0.65), a2 = off(a, 1, -0.65);
  const b0 = off(b, 0, 1.1), b1 = off(b, -1, -0.65), b2 = off(b, 1, -0.65);
  m.face([a0, b0, b1, a1], color, 0.94);
  m.face([a1, b1, b2, a2], color, 0.74);
  m.face([a2, b2, b0, a0], color, 0.88);
}

// Draws a square deck ring (outerHalf x outerHalf) with an optional central courtyard opening (innerHalf).
function platformRing(
  m: CitySolids, f: TowerFrame, y: number, h: number, outerHalf: number, innerHalf: number, color: Material,
): void {
  if (innerHalf <= 0.1) {
    m.box(f.cx, y, f.cz, outerHalf * 2, h, outerHalf * 2, color, f.yaw);
    return;
  }
  const band = outerHalf - innerHalf, mid = (outerHalf + innerHalf) / 2;
  for (const s of [-1, 1] as const) {
    const [x1, , z1] = f.at(0, y, s * mid);
    m.box(x1, y, z1, outerHalf * 2, h, band, color, f.yaw);
    const [x2, , z2] = f.at(s * mid, y, 0);
    m.box(x2, y, z2, band, h, innerHalf * 2, color, f.yaw);
  }
}

// Outer and inner half-widths (in metres) of the 4 curved legs / upper shaft at elevation h (metres).
function profileAt(h: number): { out: number; inner: number } {
  const pts: readonly [number, number, number][] = [
    [0, 62.5, 37.5],
    [14, 54.0, 31.5],
    [28, 46.2, 26.2],
    [42, 39.8, 21.8],
    [57.6, 33.8, 17.6],
    [78, 28.0, 14.0],
    [98, 23.4, 11.0],
    [115.7, 19.8, 8.6],
    [140, 15.8, 0],
    [168, 12.4, 0],
    [196, 10.2, 0],
    [224, 8.7, 0],
    [252, 7.8, 0],
    [276.1, 7.2, 0],
  ];
  if (h <= pts[0]![0]) return { out: pts[0]![1], inner: pts[0]![2] };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if (h <= b[0]) {
      const t = (h - a[0]) / (b[0] - a[0]);
      return { out: a[1] + (b[1] - a[1]) * t, inner: a[2] + (b[2] - a[2]) * t };
    }
  }
  const last = pts.at(-1)!;
  return { out: last[1], inner: last[2] };
}

// Draws one tier of the four curved lattice legs (4 chords + horizontal ties + X-bracing + golden night ribs).
function drawLegTier(m: CitySolids, f: TowerFrame, h0: number, h1: number, color: string, thick: number): void {
  const p0 = profileAt(h0), p1 = profileAt(h1);
  const y0 = metres(h0), y1 = metres(h1);
  const o0 = metres(p0.out), i0 = metres(p0.inner), o1 = metres(p1.out), i1 = metres(p1.inner);
  const glow = illuminated(color, true);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const bot: Point3[] = [f.at(sx * o0, y0, sz * o0), f.at(sx * i0, y0, sz * o0), f.at(sx * i0, y0, sz * i0), f.at(sx * o0, y0, sz * i0)];
      const top: Point3[] = [f.at(sx * o1, y1, sz * o1), f.at(sx * i1, y1, sz * o1), f.at(sx * i1, y1, sz * i1), f.at(sx * o1, y1, sz * i1)];
      for (let c = 0; c < 4; c++) {
        strut(m, bot[c]!, top[c]!, thick, c === 2 ? glow : color);
        const nxt = (c + 1) % 4;
        strut(m, top[c]!, top[nxt]!, thick * 0.72, glow);
        strut(m, bot[c]!, top[nxt]!, thick * 0.52, color);
        strut(m, bot[nxt]!, top[c]!, thick * 0.52, color);
      }
    }
  }
}

// Draws the four iconic decorative semicircular wrought-iron arches spanning between the four legs below Floor 1.
function drawArches(m: CitySolids, f: TowerFrame): void {
  const segs = 10, crownM = 39.0, springM = 14.5, girderY = metres(55.0);
  const halfSpan = metres(34.5), faceOff = metres(44.0);
  const glow = illuminated(BASE_BRONZE, true);
  for (let side = 0; side < 4; side++) {
    const alongU = side % 2 === 0, sign = side < 2 ? 1 : -1;
    const archPt = (s: number, y: number, depth = 0): Point3 =>
      alongU ? f.at(s, y, sign * (faceOff + depth)) : f.at(sign * (faceOff + depth), y, s);
    let prevIn: Point3 | undefined, prevOut: Point3 | undefined;
    for (let k = 0; k <= segs; k++) {
      const ang = (k / segs) * Math.PI;
      const s = -Math.cos(ang) * halfSpan;
      const y = metres(springM + Math.sin(ang) * (crownM - springM));
      const pIn = archPt(s, y, 0), pOut = archPt(s, y + metres(2.8), 0);
      if (prevIn && prevOut) {
        strut(m, prevIn, pIn, 0.28, glow);
        strut(m, prevOut, pOut, 0.24, BASE_BRONZE);
        strut(m, prevIn, pOut, 0.14, DARK_BRONZE);
      }
      if (k > 0 && k < segs) {
        strut(m, pOut, archPt(s, girderY, 0), 0.15, BASE_BRONZE);
      }
      prevIn = pIn;
      prevOut = pOut;
    }
  }
}

// Draws the upper tapered square lattice shaft from Floor 2 (121.5 m) up to the Summit (276.1 m).
function drawUpperShaft(m: CitySolids, f: TowerFrame): void {
  const tiers = [121.5, 138, 156, 176, 196, 216, 236, 256, 276.1];
  for (let t = 0; t + 1 < tiers.length; t++) {
    const h0 = tiers[t]!, h1 = tiers[t + 1]!;
    const r0 = metres(profileAt(h0).out), r1 = metres(profileAt(h1).out);
    const y0 = metres(h0), y1 = metres(h1);
    const col = h0 < 176 ? MID_BRONZE : TOP_BRONZE;
    const glow = illuminated(col, true);
    const thick = h0 < 176 ? 0.26 : 0.2;
    const bot: Point3[] = [f.at(-r0, y0, -r0), f.at(r0, y0, -r0), f.at(r0, y0, r0), f.at(-r0, y0, r0)];
    const top: Point3[] = [f.at(-r1, y1, -r1), f.at(r1, y1, -r1), f.at(r1, y1, r1), f.at(-r1, y1, r1)];
    for (let c = 0; c < 4; c++) {
      const nxt = (c + 1) % 4;
      strut(m, bot[c]!, top[c]!, thick, col);
      strut(m, top[c]!, top[nxt]!, thick * 0.72, glow);
      strut(m, bot[c]!, top[nxt]!, thick * 0.56, col);
      strut(m, bot[nxt]!, top[c]!, thick * 0.56, col);
    }
    // Warm vertical golden floodlight spine inside the tapering lattice shaft (bronze by day, warm gold after dusk).
    const g0 = r0 * 0.62, g1 = r1 * 0.62;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      strut(m, f.at(sx * g0, y0, sz * g0), f.at(sx * g1, y1, sz * g1), 0.14, glow);
    }
  }
  // Intermediate technical platform collar at 196 m.
  platformRing(m, f, metres(195.5), metres(1.8), metres(11.4), metres(6.5), MID_BRONZE);
}

/** Exterior of the Tour Eiffel at real proportions (330 m total height). */
export function drawEiffelTower(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const f = towerFrame(b);

  // 1. Four dressed limestone foundation pedestals (25 m x 25 m each) at the base of the legs.
  const pedMid = metres(50.0), pedW = metres(25.5);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const [px, , pz] = f.at(sx * pedMid, 0, sz * pedMid);
      m.box(px, 0, pz, pedW, metres(4.4), pedW, LOOK.stone, f.yaw);
      m.box(px, metres(4.4), pz, pedW + 0.35, metres(0.9), pedW + 0.35, LOOK.trim, f.yaw);
    }
  }

  // 2. Lower four curved lattice legs (4 m to 57.6 m) and the four decorative wrought-iron arches.
  const lowerTiers = [4.4, 16, 29, 43, 57.6];
  for (let i = 0; i + 1 < lowerTiers.length; i++) drawLegTier(m, f, lowerTiers[i]!, lowerTiers[i + 1]!, BASE_BRONZE, 0.34);
  drawArches(m, f);

  // 3. First Platform (57.6 m): 70.6 m square deck with open central court, frieze band, glazed pavilions.
  platformRing(m, f, metres(54.8), metres(3.0), metres(35.3), metres(17.2), BASE_BRONZE);
  platformRing(m, f, metres(57.8), metres(1.2), metres(35.8), metres(34.6), illuminated(BASE_BRONZE, true));
  platformRing(m, f, metres(59.0), metres(3.6), metres(33.2), metres(22.0), illuminated(LOOK.lamp, true));
  platformRing(m, f, metres(62.6), metres(0.8), metres(34.0), metres(21.2), DARK_BRONZE);

  // 4. Mid four curved lattice legs (62.6 m to 115.7 m).
  const midTiers = [62.6, 79, 97, 115.7];
  for (let i = 0; i + 1 < midTiers.length; i++) drawLegTier(m, f, midTiers[i]!, midTiers[i + 1]!, MID_BRONZE, 0.28);

  // 5. Second Platform (115.7 m): 41 m square two-tier observation deck & Jules Verne gallery.
  platformRing(m, f, metres(113.4), metres(2.5), metres(20.5), metres(8.2), MID_BRONZE);
  platformRing(m, f, metres(115.9), metres(1.1), metres(21.0), metres(19.9), illuminated(MID_BRONZE, true));
  platformRing(m, f, metres(117.0), metres(3.8), metres(18.8), metres(10.0), illuminated(LOOK.lamp, true));
  platformRing(m, f, metres(120.8), metres(0.9), metres(19.6), metres(9.4), DARK_BRONZE);

  // 6. Tapered upper lattice shaft (121.5 m to 276.1 m).
  drawUpperShaft(m, f);

  // 7. Third Platform / Summit (276.1 m): 18.5 m cantilevered gallery, glazed deck, open observation deck.
  platformRing(m, f, metres(273.5), metres(2.6), metres(9.25), 0, TOP_BRONZE);
  platformRing(m, f, metres(276.1), metres(1.0), metres(9.6), metres(8.8), illuminated(TOP_BRONZE, true));
  m.box(f.cx, metres(277.1), f.cz, metres(16.2), metres(4.4), metres(16.2), illuminated(LOOK.lamp, true), f.yaw);
  platformRing(m, f, metres(281.5), metres(1.1), metres(9.5), 0, DARK_BRONZE);
  m.box(f.cx, metres(282.6), f.cz, metres(12.0), metres(3.6), metres(12.0), TOP_BRONZE, f.yaw);

  // 8. Campanile cupola (286 m to 304 m), beacon lantern, and 330 m broadcast antenna mast.
  lathe(m, f.cx, f.cz, [
    [metres(6.2), metres(286.2)],
    [metres(5.8), metres(291.5)],
    [metres(4.4), metres(296.5)],
    [metres(2.8), metres(300.5)],
  ], 12, TOP_BRONZE);
  lathe(m, f.cx, f.cz, [[metres(3.0), metres(300.5)], [metres(3.0), metres(304.2)]], 12, selfLit(SPARKLE_WHITE, true));
  lathe(m, f.cx, f.cz, [
    [metres(2.2), metres(304.2)],
    [metres(1.2), metres(312.0)],
    [metres(0.55), metres(322.0)],
    [metres(0.18), EIFFEL_TOP],
  ], 10, DARK_BRONZE);
  for (const h of [316, 324, 329.3]) {
    lathe(m, f.cx, f.cz, [[metres(0.9), metres(h) - 0.2], [metres(0.9), metres(h) + 0.2]], 8, selfLit(BEACON_RED, true));
  }
  return EIFFEL_TOP;
}

/** Hourly 5-minute strobe sparkle (3 staggered phases) + rotating twin summit searchlight beacon after dusk. */
export function eiffelNightEffect(_map: CityMap, b: MapBuilding): LandmarkNightEffect {
  const f = towerFrame(b);
  const localAt = (su: number, y: number, sv: number): Point3 => [
    f.u[0] * su + f.v[0] * sv,
    y,
    f.u[1] * su + f.v[1] * sv,
  ];
  const phases = [citySolids(), citySolids(), citySolids()] as const;
  const sparkMat = selfLit("#ffffff", true);
  let idx = 0;
  // Distribute crisp white strobe sparkles across all four faces from 16 m up to 282 m.
  for (let h = 16; h <= 282; h += 10) {
    const p = profileAt(h);
    const out = metres(p.out) + 0.36, inner = metres(p.inner);
    const y = metres(h);
    const ptsPerSide = h < 115 ? 5 : 3;
    for (let side = 0; side < 4; side++) {
      const alongU = side % 2 === 0, sign = side < 2 ? 1 : -1;
      for (let k = 0; k < ptsPerSide; k++) {
        const frac = (k + 0.5) / ptsPerSide;
        const s = -out + frac * (out * 2);
        // Below 115 m, keep strobes on the four legs rather than in the empty arch opening.
        if (h < 112 && h > 42 && Math.abs(s) < inner * 0.85) continue;
        const [x, py, z] = alongU ? localAt(s, y, sign * out) : localAt(sign * out, y, s);
        const phase = phases[(idx * 7 + side * 3 + k) % phases.length]!;
        const r = 0.56;
        // Two crossed vertical quads (2 faces instead of 6-face cube) read bright from every 360-degree angle.
        phase.face([[x - r, py - r, z], [x + r, py - r, z], [x + r, py + r, z], [x - r, py + r, z]], sparkMat, 1);
        phase.face([[x, py - r, z - r], [x, py - r, z + r], [x, py + r, z + r], [x, py + r, z - r]], sparkMat, 1);
        idx++;
      }
    }
  }
  // Twin opposing translucent summit searchlight beams sweeping horizontally from the 302.5 m lantern.
  const beacon = citySolids();
  const y0 = metres(302.5), beamLen = metres(125), w0 = metres(1.8), w1 = metres(14.5), h1 = metres(7.5);
  const beamMat = selfLit(BEACON_BEAM, true);
  for (const dir of [-1, 1] as const) {
    const tipX = dir * beamLen;
    beacon.face([[0, y0 - w0 * 0.4, -w0], [tipX, y0 - h1 * 0.5, -w1], [tipX, y0 + h1 * 0.5, w1], [0, y0 + w0 * 0.4, w0]], beamMat, 1);
    beacon.face([[0, y0 + w0 * 0.4, -w0], [tipX, y0 + h1 * 0.5, -w1], [tipX, y0 - h1 * 0.5, w1], [0, y0 - w0 * 0.4, w0]], beamMat, 0.92);
  }
  return {
    at: [f.cx, 0, f.cz],
    sparklePhases: phases,
    sparkleMinutes: 5,
    beacon: { solids: beacon, rpm: 0.6 },
  };
}

/** Bespoke MapLandmark for Tour Eiffel: 330 m exterior, 4 visitable levels, multi-stop lifts, hourly sparkle. */
export const EIFFEL_TOWER: MapLandmark = {
  top: EIFFEL_TOP + 2,
  noRoofName: true,
  draw: drawEiffelTower,
  nightEffect: eiffelNightEffect,
  entry(_map, b) {
    // Anchor the public entrance on the Champ de Mars / East Pillar avenue outside the open-arch footpaths.
    const f = towerFrame(b);
    return [f.cx - f.v[0] * metres(75), f.cz - f.v[1] * metres(75)];
  },
  skip(map, b) {
    // Exclude stray unparented OSM tower leg/kiosk parts standing inside the 125 m base footprint.
    const own = new Set([b.index, ...(b.parts ?? [])]);
    const reach = metres(66);
    const extra: number[] = [];
    for (const other of map.buildingsNear(b.centre[0], b.centre[1], reach)) {
      if (own.has(other.index) || other.hidden) continue;
      if (Math.hypot(other.centre[0] - b.centre[0], other.centre[1] - b.centre[1]) <= reach) {
        extra.push(other.index, ...(other.parts ?? []));
      }
    }
    return extra;
  },
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    const v: Point2 = [-u[1], u[0]];
    const allPeople = own.flat().flatMap((r) => r.people);
    const summitStaff = allPeople.filter((p) => /summit|sommet|host|bar/i.test(p.role ?? ""));
    const deckStaff = allPeople.filter((p) => !summitStaff.includes(p));
    return {
      floors: [
        [room("ticket-hall", "Billetterie Pilier Est", 2), room("reception", "Esplanade", 2)],
        [{ type: "waiting", name: "1er Etage (57 m)", people: deckStaff, share: 3 }, room("cafe", "Madame Brasserie", 2)],
        [room("waiting", "2e Etage (115 m)", 3), room("cafe", "Le Jules Verne", 2)],
        [{ type: "cafe", name: "Bar a Champagne (276 m)", people: summitStaff, share: 2 }, room("waiting", "Sommet (276 m)", 2)],
      ],
      spare: eiffelSpareRoom,
      storeys: 4,
      eave: metres(14),
      levels: [0.34, EIFFEL_FLOOR1_Y, EIFFEL_FLOOR2_Y, EIFFEL_SUMMIT_Y, metres(281)],
      ceilings: [metres(14), metres(64), metres(122), metres(281)],
      lifts: EIFFEL_LIFTS,
      guestFloor: 3,
      axis: v,
      hall: { width: 4.0, through: b.centre },
      finish: LOOK.finish,
      what: "Tour Eiffel (330 m): four lattice legs, arches, three visitable platforms (57 m, 115 m, 276 m), lifts and hourly sparkle",
      fixtures: eiffelFixtures,
    };
  },
};

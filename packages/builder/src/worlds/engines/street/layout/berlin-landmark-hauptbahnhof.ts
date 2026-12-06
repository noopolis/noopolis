// Berlin Hauptbahnhof (Meinhard von Gerkan / gmp, 2006) at real dimensions:
// 321 m curved east-west glass-and-steel barrel vault over +10 m elevated Stadtbahn platforms and viaduct,
// 160 m x 40 m north-south crossing hall with cantilevered canopies over Washingtonplatz and Europaplatz,
// two 46 m tall exoskeleton steel-and-glass Buegelbauten office bridges with diagonal trusses spanning the E-W hall,
// slender 46 m DB logo tower on Washingtonplatz, sunken atrium light well and Invalidenstrasse tram canopy.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { clipRing, earClip, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { edgesOf } from "./amsterdam-landmark-kit.ts";
import {
  HBF_BUEGEL_BRIDGE_BASE, HBF_BUEGEL_LEG, HBF_BUEGEL_OFFSET, HBF_BUEGEL_SPAN, HBF_BUEGEL_THICK, HBF_CANOPY_OUT,
  HBF_DECK_HALF, HBF_EW_CROWN, HBF_EW_EAVE, HBF_EW_HALF_W, HBF_EW_LEN, HBF_NS_CROWN, HBF_NS_EAVE, HBF_NS_HALF_W,
  HBF_NS_LEN, HBF_PLAT_TOP_Y, HBF_STADTBAHN_Y, HBF_TOP, hauptbahnhofFrame, hauptbahnhofInTrackDeck, hauptbahnhofSkip,
  hauptbahnhofTrackElevation, hauptbahnhofVaultFrames, hbfMetres, type HbfFrame,
} from "./berlin-landmark-hauptbahnhof-frame.ts";
import { hauptbahnhofPlan } from "./berlin-landmark-hauptbahnhof-interior.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT, WAY_TUNNEL } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ringCentre } from "./city-map-plane.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const m = hbfMetres;
const STEEL = "#b4bec6", STEEL_DARK = "#48545c", GLASS = "#28414e", GLASS_LIGHT = "#658496";
const CONCRETE = "#b4b0a8", GRANITE = "#dad5cb", GRANITE_SIDE = "#968f83", BALLAST = "#3a3836", RAIL = "#c5cacf";
const DB_BLUE = "#172957", DB_RED = "#e2001a", WHITE = "#f2f3f0", NIGHT_FRAME = "#dceaf7", WARM = "#f4cf88";
const HALL_GLOW = "#d8ecd8", BVG_YELLOW = "#efc319", BVG_GREEN = "#1c6b42";

function localBox(
  s: CitySolids, f: HbfFrame, u: number, y: number, v: number, w: number, h: number, d: number, color: Material,
): void {
  const [x, z] = f.toWorld(u, v);
  s.box(x, y, z, w, h, d, color, f.yaw);
}

function soffit(s: CitySolids, f: HbfFrame, u: number, y: number, v: number, w: number, d: number, color: Material): void {
  const hw = w / 2, hd = d / 2;
  const p = (du: number, dv: number): Point3 => {
    const [x, z] = f.toWorld(u + du, v + dv);
    return [x, y, z];
  };
  s.face([p(-hw, -hd), p(-hw, hd), p(hw, hd), p(hw, -hd)], color, .62);
}

// Curved 321 m east-west tubular steel barrel-vault ribs & purlins following the real Stadtbahn curve.
function drawCurvedEwVaultSteel(s: CitySolids, f: HbfFrame): void {
  const ribCount = 18, archSteps = 8, halfDx = HBF_EW_LEN / 2, ribHalf = m(.38);
  const deckY = GROUND_Y + HBF_STADTBAHN_Y, eaveY = GROUND_Y + HBF_EW_EAVE, crownY = GROUND_Y + HBF_EW_CROWN;
  const pt = (dx: number, q: number): Point3 => {
    const c = f.trackAt(dx), b = q * HBF_EW_HALF_W;
    const y = eaveY + (crownY - eaveY) * Math.sqrt(Math.max(0, 1 - q * q));
    return [c.at[0] + c.across[0] * b, y, c.at[1] + c.across[1] * b];
  };
  for (let k = 0; k <= ribCount; k++) {
    const dx = -halfDx + HBF_EW_LEN * k / ribCount;
    for (let i = 0; i < archSteps; i++) {
      const q0 = -1 + 2 * i / archSteps, q1 = -1 + 2 * (i + 1) / archSteps;
      s.face([pt(dx - ribHalf, q0), pt(dx + ribHalf, q0), pt(dx + ribHalf, q1), pt(dx - ribHalf, q1)], STEEL, .95);
    }
  }
  const purlinSegs = 6;
  for (const q of [-.92, -.62, -.3, 0, .3, .62, .92]) {
    const dq = .015;
    for (let j = 0; j < purlinSegs; j++) {
      const dx0 = -halfDx + HBF_EW_LEN * j / purlinSegs, dx1 = -halfDx + HBF_EW_LEN * (j + 1) / purlinSegs;
      s.face([pt(dx0, q - dq), pt(dx1, q - dq), pt(dx1, q + dq), pt(dx0, q + dq)], STEEL_DARK, .86);
    }
  }
  // Subtle illuminated interior arch light spine along the barrel vault crown (warm greenish-white glow at night).
  for (let j = 0; j < purlinSegs; j++) {
    const dx0 = -halfDx + HBF_EW_LEN * j / purlinSegs, dx1 = -halfDx + HBF_EW_LEN * (j + 1) / purlinSegs;
    const dq = .034;
    s.face([pt(dx0, -dq), pt(dx1, -dq), pt(dx1, dq), pt(dx0, dq)], illuminated(HALL_GLOW, true), .9);
  }
  for (const [q0, q1] of [[-1, -.86], [.86, 1]] as const) {
    for (let j = 0; j < purlinSegs; j++) {
      const dx0 = -halfDx + HBF_EW_LEN * j / purlinSegs, dx1 = -halfDx + HBF_EW_LEN * (j + 1) / purlinSegs;
      s.face([pt(dx0, q0), pt(dx1, q0), pt(dx1, q1), pt(dx0, q1)], GLASS_LIGHT, .84);
    }
  }
  for (let k = 0; k <= ribCount; k += 3) {
    const dx = -halfDx + HBF_EW_LEN * k / ribCount, c = f.trackAt(dx);
    for (const side of [-1, 1]) {
      const ex = c.at[0] + c.across[0] * side * HBF_EW_HALF_W, ez = c.at[1] + c.across[1] * side * HBF_EW_HALF_W;
      s.box(ex, deckY, ez, m(.52), eaveY - deckY, m(.52), STEEL, c.yaw);
    }
  }
}

// Straight tubular steel barrel-vault ribs for the 160 m N-S hall + Washingtonplatz / Europaplatz cantilevered canopies.
function drawNsVaultSteel(s: CitySolids, f: HbfFrame): void {
  const fromA = -HBF_NS_LEN / 2 - HBF_CANOPY_OUT, toA = HBF_NS_LEN / 2 + HBF_CANOPY_OUT;
  const ribCount = 10, steps = 6, lenA = toA - fromA, ribHalf = m(.36);
  const yawNs = Math.atan2(f.ns[1], f.ns[0]);
  const pt = (a: number, q: number): Point3 => {
    const [x, z] = f.toWorld(q * HBF_NS_HALF_W, a);
    const y = HBF_NS_EAVE + (HBF_NS_CROWN - HBF_NS_EAVE) * Math.sqrt(Math.max(0, 1 - q * q));
    return [x, y, z];
  };
  for (let k = 0; k <= ribCount; k++) {
    const a = fromA + lenA * k / ribCount;
    for (let i = 0; i < steps; i++) {
      const q0 = -1 + 2 * i / steps, q1 = -1 + 2 * (i + 1) / steps;
      s.face([pt(a - ribHalf, q0), pt(a + ribHalf, q0), pt(a + ribHalf, q1), pt(a - ribHalf, q1)], STEEL, .95);
    }
  }
  for (const q of [-.85, -.5, 0, .5, .85]) {
    const dq = .015;
    s.face([pt(fromA, q - dq), pt(toA, q - dq), pt(toA, q + dq), pt(fromA, q + dq)], STEEL_DARK, .86);
  }
  for (const q of [-1, 1]) {
    const [bx, by, bz] = pt((fromA + toA) / 2, q);
    s.box(bx, by - m(.35), bz, lenA, m(.58), m(.58), STEEL, yawNs);
  }
}

// Elevated +10 m curved Stadtbahn viaduct deck, Humboldthafen steel truss piers, mapped granite platforms and rails.
function drawElevatedStadtbahn(s: CitySolids, map: CityMap, f: HbfFrame): void {
  const deckHalf = HBF_DECK_HALF, deckW = HBF_EW_HALF_W * 2;
  const deckY = GROUND_Y + HBF_STADTBAHN_Y, platY = GROUND_Y + HBF_PLAT_TOP_Y;
  const deckThick = m(1.35), deckBottom = deckY - deckThick;
  const segs = 14;
  for (let j = 0; j < segs; j++) {
    const dx0 = -deckHalf + (deckHalf * 2) * j / segs, dx1 = -deckHalf + (deckHalf * 2) * (j + 1) / segs;
    const c0 = f.trackAt(dx0), c1 = f.trackAt(dx1), hw = HBF_EW_HALF_W;
    const p = (c: typeof c0, off: number, y: number): Point3 => [c.at[0] + c.across[0] * off, y, c.at[1] + c.across[1] * off];
    s.face([p(c0, -hw, deckY - m(.08)), p(c1, -hw, deckY - m(.08)), p(c1, hw, deckY - m(.08)), p(c0, hw, deckY - m(.08))], BALLAST, .95);
    s.face([p(c0, -hw, deckBottom), p(c0, hw, deckBottom), p(c1, hw, deckBottom), p(c1, -hw, deckBottom)], STEEL_DARK, .62);
    for (const side of [-1, 1]) {
      const a0 = p(c0, side * hw, deckBottom), a1 = p(c1, side * hw, deckBottom);
      const b0 = p(c0, side * hw, deckY + m(.95)), b1 = p(c1, side * hw, deckY + m(.95));
      s.face(side > 0 ? [a0, a1, b1, b0] : [a1, a0, b0, b1], CONCRETE, side > 0 ? .88 : .74);
    }
    const midDx = (dx0 + dx1) / 2;
    if (Math.abs(midDx) > HBF_NS_HALF_W + m(6)) {
      const cm = f.trackAt(midDx);
      for (const off of [-m(21), -m(7), m(7), m(21)]) {
        s.box(cm.at[0] + cm.across[0] * off, 0, cm.at[1] + cm.across[1] * off, m(1.6), deckBottom, m(1.6), CONCRETE, cm.yaw);
      }
      s.box(cm.at[0], deckBottom - m(1.2), cm.at[1], m(1.3), m(1.2), deckW - m(2), STEEL_DARK, cm.yaw);
      // Steel truss diagonal bracing along the outer viaduct approaches (east Humboldthafen & west Moabit spans).
      if (Math.abs(midDx) > HBF_EW_LEN / 2 - m(24)) {
        for (const side of [-1, 1]) {
          const sx0 = c0.at[0] + c0.across[0] * side * (hw - m(.6)), sz0 = c0.at[1] + c0.across[1] * side * (hw - m(.6));
          const sx1 = c1.at[0] + c1.across[0] * side * (hw - m(.6)), sz1 = c1.at[1] + c1.across[1] * side * (hw - m(.6));
          s.face([[sx0, deckBottom - m(3.2), sz0], [sx1, deckBottom, sz1], [sx1, deckBottom - m(.5), sz1], [sx0, deckBottom - m(3.7), sz0]], STEEL_DARK, .82);
        }
      }
    }
  }

  // Real mapped curved granite island platforms extruded at +10 m inside the viaduct clip box.
  const clipBox: [number, number, number, number] = [
    f.centre[0] - deckHalf + m(2), f.centre[0] + deckHalf - m(2),
    f.centre[1] - m(95), f.centre[1] + m(95),
  ];
  for (const cover of map.cover) {
    if (cover.kind !== "platform" || ringArea(cover.rings[0] ?? []) < 120) continue;
    if (cover.box[1] < clipBox[0] || cover.box[0] > clipBox[1] || cover.box[3] < clipBox[2] || cover.box[2] > clipBox[3]) continue;
    const clipped = clipRing(cover.rings[0] ?? [], clipBox);
    if (clipped.length < 3 || ringArea(clipped) < 30) continue;
    const [pcx, pcz] = ringCentre(clipped);
    if (Math.abs(pcz - f.trackAt(pcx - f.centre[0]).at[1]) > HBF_EW_HALF_W + m(4)) continue;
    for (const tri of earClip(clipped)) s.face(tri.map(([x, z]): Point3 => [x, platY, z]), GRANITE, .98);
    for (const e of edgesOf(clipped, .5)) {
      s.face([[e.a[0], deckY - m(.08), e.a[1]], [e.b[0], deckY - m(.08), e.b[1]],
        [e.b[0], platY, e.b[1]], [e.a[0], platY, e.a[1]]], GRANITE_SIDE, .82);
    }
    const pob = orientedBox(clipped), pyaw = Math.atan2(pob.u[1], pob.u[0]);
    const pLen = pob.hi[0] - pob.lo[0], pMidU = (pob.lo[0] + pob.hi[0]) / 2, pMidV = (pob.lo[1] + pob.hi[1]) / 2;
    const pAt = (su: number): Point2 => [pob.u[0] * su + pob.v[0] * pMidV, pob.u[1] * su + pob.v[1] * pMidV];
    for (const frac of [-.34, 0, .34]) {
      const [sx, sz] = pAt(pMidU + pLen * frac);
      s.box(sx, platY, sz, m(.22), m(3.3), m(.22), STEEL_DARK, pyaw);
      s.box(sx, platY + m(2.9), sz, m(6.4), m(.9), m(.36), DB_BLUE, pyaw);
      s.box(sx, platY + m(3.15), sz, m(4.6), m(.24), m(.42), illuminated(WHITE, true), pyaw);
      s.box(sx, platY + m(4.2), sz, m(14), m(.28), m(.7), illuminated(WARM, true), pyaw);
    }
  }

  const railY = deckY, halfGauge = m(.72), railW = m(.12);
  for (const rail of map.rails) {
    if (rail.kind !== "rail" || (rail.flags & WAY_TUNNEL)) continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const a = rail.points[i]!, c = rail.points[i + 1]!;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, dx = mx - f.centre[0];
      if (Math.abs(dx) > deckHalf || Math.abs(mz - f.trackAt(dx).at[1]) > HBF_EW_HALF_W - m(1)) continue;
      const rdx = c[0] - a[0], rdz = c[1] - a[1], len = Math.hypot(rdx, rdz);
      if (len < .4) continue;
      const nx = -rdz / len, nz = rdx / len;
      for (const side of [-1, 1]) {
        const ox = nx * halfGauge * side, oz = nz * halfGauge * side;
        s.face([
          [a[0] + ox - nx * railW, railY, a[1] + oz - nz * railW],
          [c[0] + ox - nx * railW, railY, c[1] + oz - nz * railW],
          [c[0] + ox + nx * railW, railY, c[1] + oz + nz * railW],
          [a[0] + ox + nx * railW, railY, a[1] + oz + nz * railW],
        ], RAIL, .95);
      }
    }
  }
}

// Two 46 m tall exoskeleton steel-and-glass Buegelbauten portal-frame office bridges straddling the E-W hall.
function drawBuegelbauten(s: CitySolids, f: HbfFrame): void {
  const legHalfT = HBF_BUEGEL_SPAN / 2;
  const legCentreT = legHalfT - HBF_BUEGEL_LEG / 2;
  const bridgeSpanT = HBF_BUEGEL_SPAN - HBF_BUEGEL_LEG * 2;
  const bridgeH = HBF_TOP - HBF_BUEGEL_BRIDGE_BASE;

  for (const side of [-1, 1]) {
    const u = side * HBF_BUEGEL_OFFSET;
    for (const end of [-1, 1]) {
      const v = end * legCentreT;
      localBox(s, f, u, 0, v, HBF_BUEGEL_THICK, HBF_TOP, HBF_BUEGEL_LEG, GLASS);
      localBox(s, f, u, m(.5), v, HBF_BUEGEL_THICK + m(.25), m(4.2), HBF_BUEGEL_LEG - m(2.4), illuminated(WARM, true));
      for (const fl of [10, 16, 22, 31, 37, 41]) {
        if ((fl + (side > 0 ? 1 : 0) + (end > 0 ? 2 : 0)) % 2 === 0) {
          localBox(s, f, u, m(fl), v, HBF_BUEGEL_THICK + m(.2), m(1.5), HBF_BUEGEL_LEG - m(5), illuminated(WARM, true));
        }
      }
    }
    localBox(s, f, u, HBF_BUEGEL_BRIDGE_BASE, 0, HBF_BUEGEL_THICK, bridgeH, bridgeSpanT + m(2), GLASS);
    soffit(s, f, u, HBF_BUEGEL_BRIDGE_BASE, 0, HBF_BUEGEL_THICK, bridgeSpanT, STEEL_DARK);
    for (const fl of [31, 37, 42]) {
      localBox(s, f, u, m(fl), 0, HBF_BUEGEL_THICK + m(.18), m(1.5), bridgeSpanT - m(6), illuminated(WARM, true));
    }
    // Diagonal steel V-trusses inside the bridge span leaping over the E-W glass barrel vault.
    const trussStep = bridgeSpanT / 4;
    for (let i = 0; i < 4; i++) {
      const t0 = -bridgeSpanT / 2 + i * trussStep, t1 = t0 + trussStep, tm = (t0 + t1) / 2;
      for (const faceSide of [-1, 1]) {
        const fu = u + faceSide * (HBF_BUEGEL_THICK / 2 + m(.38));
        const p = (t: number, y: number): Point3 => {
          const [x, z] = f.toWorld(fu, t);
          return [x, y, z];
        };
        const yLo = HBF_BUEGEL_BRIDGE_BASE + m(.8), yHi = HBF_TOP - m(1.2), dw = m(.55);
        s.face([p(t0, yLo), p(t0 + dw, yLo), p(tm + dw, yHi), p(tm, yHi)], STEEL, .95);
        s.face([p(tm, yHi), p(tm + dw, yHi), p(t1 + dw, yLo), p(t1, yLo)], STEEL, .9);
      }
    }
    // Exoskeleton horizontal steel floor slabs + cool-white illuminated bridge cornice bands at night.
    for (const h of [6.5, 13.0, 19.5, 28.0, 34.0, 40.0, 45.6]) {
      if (h < 27.5) {
        for (const end of [-1, 1]) {
          localBox(s, f, u, m(h), end * legCentreT, HBF_BUEGEL_THICK + m(.7), m(.68), HBF_BUEGEL_LEG + m(.7), STEEL);
        }
      } else {
        localBox(s, f, u, m(h), 0, HBF_BUEGEL_THICK + m(.75), m(.72), HBF_BUEGEL_SPAN + m(.75), STEEL);
      }
    }
    // Cool-white night architectural outline along the top parapet & bridge soffit edges (as seen from the Spree).
    for (const h of [28.1, 45.7]) {
      localBox(s, f, u, m(h), 0, HBF_BUEGEL_THICK + m(.85), m(.35), HBF_BUEGEL_SPAN + m(.85), illuminated(NIGHT_FRAME, true));
    }
    for (let t = -legHalfT; t <= legHalfT + .01; t += HBF_BUEGEL_SPAN / 8) {
      const y0 = Math.abs(t) < legHalfT - HBF_BUEGEL_LEG - m(1) ? HBF_BUEGEL_BRIDGE_BASE : 0;
      for (const faceSide of [-1, 1]) {
        localBox(s, f, u + faceSide * (HBF_BUEGEL_THICK / 2 + m(.22)), y0, t, m(.54), HBF_TOP - y0, m(.54), STEEL);
      }
    }
    for (const end of [-1, 1]) {
      const endT = end * (legHalfT + m(.28));
      for (const faceSide of [-1, 1]) {
        localBox(s, f, u + faceSide * (HBF_BUEGEL_THICK / 2 + m(.24)), m(1.2), endT, m(.36), HBF_TOP - m(1.4), m(.36), illuminated(NIGHT_FRAME, true));
      }
      for (const h of [13.2, 28.2, 45.7]) {
        localBox(s, f, u, m(h), endT, HBF_BUEGEL_THICK + m(.5), m(.32), m(.34), illuminated(NIGHT_FRAME, true));
      }
      localBox(s, f, u, HBF_TOP, end * legCentreT, HBF_BUEGEL_THICK * .58, m(1.4), HBF_BUEGEL_LEG * .42, STEEL_DARK);
    }
  }
}

// North-South crossing hall portals, cantilevered entrance canopies, sunken atrium light well, DB tower and forecourts.
function drawCrossingHallAndForecourts(s: CitySolids, map: CityMap, f: HbfFrame): void {
  const halfNs = HBF_NS_LEN / 2;
  localBox(s, f, 0, 0, 0, HBF_BUEGEL_OFFSET * 2 - HBF_BUEGEL_THICK, m(.35), HBF_NS_LEN, GRANITE);
  localBox(s, f, 0, m(.36), 0, m(26), m(.08), m(52), "#21262c");
  for (const du of [-m(9), -m(3), m(3), m(9)]) {
    localBox(s, f, du, m(.44), 0, m(2.2), m(.12), m(46), illuminated("#8c96a0", true));
  }
  for (const end of [-1, 1]) {
    const wallT = end * halfNs;
    localBox(s, f, 0, m(.4), wallT, HBF_NS_HALF_W * 2, HBF_NS_EAVE - m(.4), m(.55), GLASS);
    localBox(s, f, 0, m(.5), wallT - end * m(.5), HBF_NS_HALF_W * 1.85, m(6.5), m(.6), illuminated(WARM, true));
    for (const h of [5.5, 11.0, 16.5, 20.8]) {
      localBox(s, f, 0, m(h), wallT, HBF_NS_HALF_W * 2 + m(.3), m(.42), m(.85), STEEL);
    }
    for (let u = -HBF_NS_HALF_W + m(5); u <= HBF_NS_HALF_W - m(5); u += m(5)) {
      localBox(s, f, u, m(.4), wallT, m(.32), HBF_NS_EAVE - m(.4), m(.75), STEEL_DARK);
    }
    // Illuminated DB emblem & Berlin Hauptbahnhof header over Washingtonplatz & Europaplatz entrances.
    localBox(s, f, 0, m(7.8), wallT + end * m(.55), m(5.2), m(3.1), m(.25), illuminated(WHITE, true));
    localBox(s, f, 0, m(8.1), wallT + end * m(.62), m(4.5), m(2.4), m(.2), DB_RED);
    localBox(s, f, 0, m(8.4), wallT + end * m(.68), m(3.6), m(1.6), m(.18), illuminated(WHITE, true));
    // Cantilevered canopy visor edge beam and warm soffit glow bar.
    const tipT = end * (halfNs + HBF_CANOPY_OUT);
    localBox(s, f, 0, HBF_NS_EAVE - m(.2), tipT, HBF_NS_HALF_W * 2, m(.55), m(.55), STEEL);
    localBox(s, f, 0, HBF_NS_EAVE - m(.5), tipT - end * m(3), HBF_NS_HALF_W * 1.6, m(.22), m(.5), illuminated(NIGHT_FRAME, true));
    // Washingtonplatz (south) and Europaplatz (north) granite terraces & seating walls.
    const plazaT = end * (halfNs + HBF_CANOPY_OUT + m(12));
    localBox(s, f, 0, 0, plazaT, HBF_NS_HALF_W * 2.5, m(.2), m(24), GRANITE);
    for (const bu of [-m(16), m(16)]) {
      localBox(s, f, bu, m(.2), plazaT + end * m(5), m(12), m(.55), m(1.4), GRANITE_SIDE);
    }
  }
  // Slender 46 m DB ventilation & logo tower on SW Washingtonplatz corner.
  const twU = -HBF_BUEGEL_OFFSET - HBF_BUEGEL_THICK / 2 - m(9.5), twV = HBF_BUEGEL_SPAN / 2 - m(12);
  localBox(s, f, twU, 0, twV, m(8.2), HBF_TOP, m(8.2), "#a4aeb4");
  for (let h = 8; h <= 40; h += 8) localBox(s, f, twU, m(h), twV, m(8.6), m(.36), m(8.6), STEEL_DARK);
  localBox(s, f, twU, m(38.2), twV, m(8.9), m(5.4), m(8.9), illuminated(WHITE, true));
  localBox(s, f, twU, m(38.8), twV, m(9.1), m(4.2), m(9.1), DB_RED);
  localBox(s, f, twU, m(39.4), twV, m(9.25), m(2.9), m(9.25), illuminated(WHITE, true));

  // Invalidenstrasse tram stop canopy (S+U Hauptbahnhof) at the mapped tram stop north of Europaplatz.
  const tramStop = map.stops.find((st) => st.kind === "tram" && /hauptbahnhof/i.test(st.name));
  if (tramStop) {
    const [sx, sz] = tramStop.at, tramYaw = f.yaw;
    s.box(sx, 0, sz, m(44), m(.24), m(9.5), GRANITE, tramYaw);
    for (const off of [-m(16), -m(5), m(5), m(16)]) {
      s.box(sx + Math.cos(tramYaw) * off, m(.24), sz + Math.sin(tramYaw) * off, m(.36), m(4.4), m(.36), STEEL_DARK, tramYaw);
    }
    s.box(sx, m(4.6), sz, m(42), m(.38), m(10.5), STEEL, tramYaw);
    s.box(sx, m(4.45), sz, m(38), m(.18), m(4.2), illuminated(WARM, true), tramYaw);
    const tx = sx + Math.cos(tramYaw) * m(22.5), tz = sz + Math.sin(tramYaw) * m(22.5);
    s.box(tx, m(.24), tz, m(.35), m(3.4), m(.35), BVG_YELLOW, tramYaw);
    s.box(tx, m(3.2), tz, m(.95), m(.95), m(.42), BVG_GREEN, tramYaw);
  }
}

/** Draws Berlin Hauptbahnhof at real dimensions with curved elevated Stadtbahn, Buegelbauten and forecourts. */
export function drawHauptbahnhof(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = hauptbahnhofFrame(b);
  drawElevatedStadtbahn(s, map, f);
  drawCurvedEwVaultSteel(s, f);
  drawNsVaultSteel(s, f);
  drawBuegelbauten(s, f);
  drawCrossingHallAndForecourts(s, map, f);
  return HBF_TOP + m(1.4);
}

/** Berlin Hauptbahnhof landmark definition wired into berlinLandmarks. */
export const HAUPTBAHNHOF: MapLandmark = {
  top: 48 / CITY_UNIT,
  noRoofName: true,
  draw: drawHauptbahnhof,
  skip: hauptbahnhofSkip,
  sheds: hauptbahnhofVaultFrames,
  trackElevation: (map, b, x, z, baseY) => hauptbahnhofTrackElevation(map, x, z, b, baseY),
  trackDeck: (map, b, x, z) => hauptbahnhofInTrackDeck(map, x, z, b),
  plan: hauptbahnhofPlan,
};

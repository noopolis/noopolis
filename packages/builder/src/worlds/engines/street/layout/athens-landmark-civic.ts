// Classical Athens civic, assembly, fortification, theatre, gymnasion & landscape landmarks (c. 400 BC)
// seated directly onto the real Copernicus DEM terrain:
// - Pnyx Assembly (Period II c. 404/403 BC): curved retaining wall & auditorium carved directly into the Pnyx hillside
// - Areopagus rocky council outcrop & stone benches on the real Areopagus crag
// - Dipylon Gate, Sacred Gate & Pompeion in Kerameikos
// - Theatre of Dionysos (Classical timber-benched phase rising up the Acropolis south slope) & Odeion of Pericles
// - City Palaistra (peristyle wrestling court) & Attic limestone hill crests (Mouseion, Hill of the Nymphs)
import type { CitySolids } from "../../../shared/layout/index.ts";
import { cap, lathe, polygon, prism, pyramid } from "./amsterdam-landmark-kit.ts";
import {
  colonnadeRow, crepidoma, doricEntablature, expandRing, frameOf, groundYAt, landmarkElevation, local2, localRect, m2u,
  pedimentRoof, precinctOliveTree, scaleRing,
} from "./athens-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const PNYX_TOP = m2u(8.5);
export const AREOPAGUS_TOP = m2u(4.5);
export const GATE_TOP = m2u(12.5);
export const THEATRE_TOP = m2u(13.0);
export const ODEION_TOP = m2u(15.5);
export const PALAISTRA_TOP = m2u(9.0);
export const HILL_TOP = m2u(3.6);

/**
 * The Pnyx (Period II c. 404/403 BC): auditorium carved directly into the real DEM Pnyx hillside.
 * Determines downhill (Agora-facing) vs uphill (rock-cut scarp) orientation directly from the terrain
 * slope so the curved Period II ashlar retaining wall holds the lower bowl, concentric stepped seating
 * tiers rise seamlessly up the hillside bedrock, and the rock-cut scarp, monumental speaker's bema and
 * Altar of Zeus Agoraios sit embedded in the upper hill.
 */
export function drawPnyx(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  // Measure real DEM slope along +-v so uphillDir always points INTO the rising Pnyx hill.
  const posPt = local2(f, 0, f.wid * 0.38), negPt = local2(f, 0, -f.wid * 0.38);
  const posY = groundYAt(map, posPt[0], posPt[1]), negY = groundYAt(map, negPt[0], negPt[1]);
  const uphill: 1 | -1 = posY >= negY ? 1 : -1;
  const downhill = -uphill;
  const lowY = Math.min(posY, negY);
  const highY = Math.max(posY, negY);
  const bowlFloorY = lowY + Math.max(m2u(2.0), (highY - lowY) * 0.35);

  // 1. Monumental curved Period II ashlar retaining wall gripping the downhill (Agora-facing) hillside arc.
  const arcSteps = 12;
  const arcPts: Point2[] = [];
  for (let i = 0; i < arcSteps; i++) {
    const frac = i / (arcSteps - 1);
    const a = -Math.PI * 0.88 + frac * Math.PI * 0.76; // semicircle on negative sin side
    const s = Math.cos(a) * f.len * 0.44;
    const t = Math.sin(a) * f.wid * 0.42 * uphill; // points toward downhill (-uphill)
    const [wx, wz] = local2(f, s, t);
    arcPts.push([wx, wz]);
    const gHere = groundYAt(map, wx, wz);
    const footY = gHere - m2u(2.8);
    const wallTop = bowlFloorY + m2u(0.65);
    const tangentYaw = f.yaw + a * uphill + Math.PI / 2;
    m.box(wx, footY, wz, f.len * 0.115, Math.max(m2u(2.2), wallTop - footY), m2u(2.6), L.limestone, tangentYaw);
    m.box(wx, wallTop, wz, f.len * 0.115, m2u(0.45), m2u(2.8), L.limestoneDark, tangentYaw);
  }
  // Curved retained gravel assembly terrace floor inside the semicircular wall.
  const floorPoly: Point2[] = [...arcPts, local2(f, f.len * 0.42, uphill * f.wid * 0.2), local2(f, -f.len * 0.42, uphill * f.wid * 0.2)];
  cap(m, floorPoly, bowlFloorY + 0.04, L.sand, 0.98);

  // 2. Concentric curved auditorium seating tiers (koilon) carved into the rising hillside slope.
  const tiers = 7;
  const tierRiseTotal = Math.max(m2u(4.5), highY - bowlFloorY + m2u(1.4));
  const peakY = bowlFloorY + tierRiseTotal;
  for (let ti = 0; ti < tiers; ti++) {
    const frac = ti / (tiers - 1);
    const rS = f.len * (0.2 + frac * 0.22);
    const rT = f.wid * (0.12 + frac * 0.24);
    const tierY = bowlFloorY + m2u(0.45) + frac * tierRiseTotal;
    const segs = 9;
    for (let k = 0; k < segs; k++) {
      const a = -Math.PI * 0.8 + (k / (segs - 1)) * Math.PI * 0.6;
      const s = Math.cos(a) * rS;
      const t = (downhill * f.wid * 0.08) + uphill * (Math.abs(Math.sin(a)) * rT);
      const [tx, tz] = local2(f, s, t);
      const stepFoot = Math.min(bowlFloorY, groundYAt(map, tx, tz) - m2u(1.2));
      const yaw = f.yaw + (a + Math.PI / 2) * uphill;
      m.box(tx, stepFoot, tz, (rS * 1.9) / segs + m2u(0.5), tierY - stepFoot, m2u(2.2), ti % 2 === 0 ? L.limestone : L.marbleShade, yaw);
    }
  }

  // 3. Rock-cut vertical scarp face carved into the upper Pnyx bedrock crest (+uphill).
  const [sx, sz] = local2(f, 0, uphill * f.wid * 0.36);
  const scarpFoot = Math.min(bowlFloorY, groundYAt(map, sx, sz) - m2u(1.8));
  const scarpTop = peakY + m2u(2.4);
  for (const angleSign of [-1, 1] as const) {
    const [wx, wz] = local2(f, angleSign * f.len * 0.19, uphill * f.wid * 0.34);
    m.box(wx, scarpFoot, wz, f.len * 0.42, scarpTop - scarpFoot, m2u(3.2), L.rockMid, f.yaw - angleSign * 0.24 * uphill);
  }

  // 4. Monumental rock-cut marble Speaker's Bema (3-stepped platform) & Altar of Zeus Agoraios.
  const [bx, bz] = local2(f, 0, uphill * f.wid * 0.25);
  const bemaBase = Math.max(bowlFloorY + m2u(1.2), groundYAt(map, bx, bz) - m2u(0.5));
  m.box(bx, scarpFoot, bz, m2u(10.0), (bemaBase - scarpFoot) + m2u(1.2), m2u(6.8), L.marbleShade, f.yaw);
  m.box(bx, bemaBase + m2u(1.2), bz, m2u(7.4), m2u(1.1), m2u(5.0), L.marble, f.yaw);
  m.box(bx, bemaBase + m2u(2.3), bz, m2u(4.8), m2u(1.1), m2u(3.4), L.marble, f.yaw);
  const [ax, az] = local2(f, 0, uphill * f.wid * 0.38);
  m.box(ax, bemaBase + m2u(0.8), az, m2u(5.2), m2u(1.8), m2u(3.6), L.marble, f.yaw);

  // 5. Twin downhill entry staircases climbing from the Agora slope through the Period II retaining wall.
  for (const side of [-1, 1] as const) {
    const [ex, ez] = local2(f, side * f.len * 0.22, downhill * f.wid * 0.38);
    const stairFoot = groundYAt(map, ex, ez) - m2u(1.6);
    for (let st = 0; st < 4; st++) {
      const [px, pz] = local2(f, side * f.len * 0.22, downhill * (f.wid * 0.44 - st * m2u(2.0)));
      const h = (bowlFloorY - stairFoot) * ((st + 1) / 4);
      m.box(px, stairFoot, pz, m2u(4.2), Math.max(m2u(1.0), h), m2u(2.1), L.limestoneDark, f.yaw);
    }
  }
  return Math.max(scarpTop, bemaBase + m2u(3.6));
}

/** Areopagus Hill: limestone council crest, rock-cut stairs & stone benches crowning the real DEM Areopagus crag. */
export function drawAreopagus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const crest = scaleRing(outer, 0.54);
  prism(m, crest, skirtY, baseY + m2u(2.2), L.rockMid, L.rockLight);
  const topY = baseY + m2u(2.2);
  for (const side of [-1, 1] as const) {
    const [bx, bz] = local2(f, side * m2u(7.5), 0);
    m.box(bx, topY, bz, m2u(2.2), m2u(0.95), m2u(12.0), L.marbleShade, f.yaw);
  }
  const [ax, az] = local2(f, 0, -m2u(5));
  m.box(ax, topY, az, m2u(3.0), m2u(1.3), m2u(2.4), L.marble, f.yaw);
  for (let i = 0; i < 6; i++) {
    const [rx, rz] = local2(f, f.len * 0.24 + i * m2u(1.9), f.wid * 0.16);
    const gy = groundYAt(map, rx, rz);
    m.box(rx, gy - m2u(1.0), rz, m2u(2.4), Math.max(m2u(1.4), topY - gy + m2u(0.5) - i * m2u(0.5)), m2u(4.5), L.limestoneDark, f.yaw);
  }
  return topY + m2u(1.8);
}

/** Dipylon Gate: monumental double-courtyard twin-towered fortress gate of the Themistoclean Wall. */
export function drawDipylonGate(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY: y0, skirtY } = landmarkElevation(map, b);
  const wallH = m2u(8.6), towerH = m2u(11.6);
  for (const side of [-1, 1] as const) {
    const sideWall = localRect(f, -f.len * 0.45, f.len * 0.45, side * f.wid * 0.3, side * f.wid * 0.48);
    prism(m, sideWall, skirtY, y0 + wallH, L.poros, L.limestoneDark);
    prism(m, expandRing(sideWall, m2u(0.18)), y0 + wallH, y0 + wallH + m2u(0.95), L.limestone, L.limestoneDark);
  }
  for (const end of [-1, 1] as const) {
    for (const side of [-1, 1] as const) {
      const [tx, tz] = local2(f, end * f.len * 0.36, side * f.wid * 0.36);
      m.box(tx, skirtY, tz, m2u(8.2), (y0 - skirtY) + towerH, m2u(8.2), L.limestone, f.yaw);
      m.box(tx, y0 + towerH, tz, m2u(8.9), m2u(0.75), m2u(8.9), L.limestoneDark, f.yaw);
      const tRing = localRect({ ...f, cx: tx, cz: tz }, -m2u(4.5), m2u(4.5), -m2u(4.5), m2u(4.5));
      pyramid(m, tRing, y0 + towerH + m2u(0.75), y0 + towerH + m2u(2.7), L.terracotta);
    }
    const [gx, gz] = local2(f, end * f.len * 0.36, 0);
    m.box(gx, skirtY, gz, m2u(2.4), (y0 - skirtY) + m2u(5.2), m2u(1.8), L.limestoneDark, f.yaw);
    m.box(gx, y0 + m2u(5.2), gz, m2u(3.2), m2u(3.4), f.wid * 0.56, L.limestone, f.yaw);
    for (const leaf of [-1, 1] as const) {
      const [lx, lz] = local2(f, end * f.len * 0.36, leaf * f.wid * 0.14);
      m.box(lx, y0, lz, m2u(0.45), m2u(4.8), f.wid * 0.18, L.bronzeDark, f.yaw);
    }
  }
  return y0 + towerH + m2u(2.8);
}

/** Sacred Gate: twin ashlar fortress towers straddling the Sacred Way and Eridanos stream. */
export function drawSacredGate(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY: y0, skirtY } = landmarkElevation(map, b);
  const towerH = m2u(10.2);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = local2(f, 0, side * f.wid * 0.34);
    m.box(tx, skirtY, tz, m2u(7.4), (y0 - skirtY) + towerH, m2u(6.4), L.limestone, f.yaw);
    m.box(tx, y0 + towerH, tz, m2u(8.0), m2u(0.65), m2u(7.0), L.limestoneDark, f.yaw);
    const tRing = localRect({ ...f, cx: tx, cz: tz }, -m2u(4.1), m2u(4.1), -m2u(3.6), m2u(3.6));
    pyramid(m, tRing, y0 + towerH + m2u(0.65), y0 + towerH + m2u(2.3), L.terracotta);
  }
  m.box(f.cx, y0 + m2u(4.8), f.cz, m2u(4.2), m2u(3.2), f.wid * 0.55, L.limestone, f.yaw);
  m.box(f.cx, y0, f.cz, m2u(0.45), m2u(4.5), f.wid * 0.32, L.bronzeDark, f.yaw);
  return y0 + towerH + m2u(2.4);
}

/** Pompeion (c. 400 BC) & City Palaistra: peristyle colonnaded courtyard halls with ribbed terracotta roofs. */
export function drawPeristyleHall(m: CitySolids, map: CityMap, b: MapBuilding, sandCourt: boolean): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY: y0, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, outer, y0, m2u(0.6), 2, L.limestone, m2u(0.35), skirtY);
  const wallH = m2u(5.2);
  const courtW = f.len * 0.56, courtD = f.wid * 0.54;
  const courtRing = localRect(f, -courtW / 2, courtW / 2, -courtD / 2, courtD / 2);
  cap(m, courtRing, styleY + 0.04, sandCourt ? L.sand : L.marbleShade, 1.0);
  const strips: readonly [number, number, number, number][] = [
    [-f.len / 2, f.len / 2, -f.wid / 2, -courtD / 2 - m2u(1.8)],
    [-f.len / 2, f.len / 2, courtD / 2 + m2u(1.8), f.wid / 2],
    [-f.len / 2, -courtW / 2 - m2u(1.8), -courtD / 2 - m2u(1.8), courtD / 2 + m2u(1.8)],
    [courtW / 2 + m2u(1.8), f.len / 2, -courtD / 2 - m2u(1.8), courtD / 2 + m2u(1.8)],
  ];
  for (const [s0, s1, t0, t1] of strips) {
    const wing = localRect(f, s0, s1, t0, t1);
    prism(m, wing, styleY, styleY + wallH, L.plaster, L.terracotta);
    pedimentRoof(m, wing, styleY + wallH, m2u(1.35), L.terracotta, L.plaster, {
      acroteria: false, sculptures: false, tympanumColor: L.plaster, ribColor: L.terracottaRib,
      eaveOverhang: m2u(0.35), gableOverhang: m2u(0.2),
    });
  }
  const cs = courtW / 2 + m2u(0.9), ct = courtD / 2 + m2u(0.9);
  colonnadeRow(m, local2(f, -cs, -ct), local2(f, cs, -ct), 7, styleY, wallH - m2u(0.2), m2u(0.28), "doric", L.marble);
  colonnadeRow(m, local2(f, -cs, ct), local2(f, cs, ct), 7, styleY, wallH - m2u(0.2), m2u(0.28), "doric", L.marble);
  colonnadeRow(m, local2(f, -cs, -ct), local2(f, -cs, ct), 6, styleY, wallH - m2u(0.2), m2u(0.28), "doric", L.marble);
  colonnadeRow(m, local2(f, cs, -ct), local2(f, cs, ct), 6, styleY, wallH - m2u(0.2), m2u(0.28), "doric", L.marble);
  return styleY + wallH + m2u(1.8);
}

/**
 * Theatre of Dionysos on the Acropolis south slope: semicircular horseshoe cavea (koilon) cut directly
 * into the rising south hillside (matching the Pnyx's terrain-driven hillside carving), with sunken
 * circular orchestra, marble thymele altar, concentric limestone & timber seating tiers divided by
 * radial stairways (klimakes), analemma wing retaining walls, and classical skene stage house.
 */
export function drawTheatreDionysos(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  // Measure real DEM slope along +-v so uphill always points INTO the rising Acropolis south slope.
  const posPt = local2(f, 0, f.wid * 0.42), negPt = local2(f, 0, -f.wid * 0.42);
  const posY = groundYAt(map, posPt[0], posPt[1]), negY = groundYAt(map, negPt[0], negPt[1]);
  const uphill: 1 | -1 = posY >= negY ? 1 : -1;
  const downhill = -uphill;

  // 1. Sunken circular orchestra & marble thymele altar on the lower (downhill) south terrace.
  const orchT = downhill * f.wid * 0.24;
  const [ox, oz] = local2(f, 0, orchT);
  const orchY = groundYAt(map, ox, oz) + m2u(0.35);
  const orchR = m2u(10.0);
  const orchRing = polygon(ox, oz, orchR, 20);
  const euripos = polygon(ox, oz, orchR + m2u(1.2), 20);
  prism(m, euripos, orchY - m2u(3.2), orchY - m2u(0.12), L.limestone, L.marbleShade);
  prism(m, orchRing, orchY - m2u(2.0), orchY + m2u(0.08), L.limestone, L.sand);
  // Central marble thymele (altar of Dionysos) in the orchestra.
  m.box(ox, orchY + m2u(0.08), oz, m2u(2.2), m2u(0.45), m2u(2.2), L.marbleShade, f.yaw);
  m.box(ox, orchY + m2u(0.53), oz, m2u(1.4), m2u(1.05), m2u(1.4), L.marble, f.yaw);

  // 2. Semicircular/horseshoe cavea (koilon) carved into the rising Acropolis south hillside.
  const tiers = 10;
  const arcSpan = Math.PI * 1.06; // ~190-degree horseshoe wrapping around the orchestra
  const arcHalf = arcSpan / 2;
  const segs = 14;
  const innerR = orchR + m2u(1.5);
  const outerR = Math.min(f.len * 0.49, m2u(30.5));
  const tierDepth = (outerR - innerR) / tiers;
  const highY = Math.max(posY, negY);
  const riseTotal = Math.max(m2u(11.5), highY - orchY + m2u(2.6));
  let peakY = orchY + riseTotal;

  for (let ti = 0; ti < tiers; ti++) {
    const frac = (ti + 0.5) / tiers;
    const r = innerR + frac * (outerR - innerR);
    const baseTierY = orchY + m2u(0.6) + (ti / (tiers - 1)) * riseTotal;
    const segArc = (arcSpan * r) / segs + m2u(0.35);
    for (let k = 0; k < segs; k++) {
      const theta = -arcHalf + ((k + 0.5) / segs) * arcSpan;
      // theta = 0 points straight uphill (+uphill * v); +-pi/2 points east/west (+-u).
      const s = Math.sin(theta) * r;
      const t = orchT + uphill * Math.cos(theta) * r * 0.92;
      const [tx, tz] = local2(f, s, t);
      const gHere = groundYAt(map, tx, tz);
      const tierTop = Math.max(baseTierY, gHere + m2u(0.85));
      const foot = Math.min(orchY - m2u(0.8), gHere - m2u(2.4));
      const yaw = f.yaw - theta * uphill;
      const benchColor = ti === 0 ? L.marble : ti % 2 === 0 ? L.limestone : L.marbleShade;
      m.box(tx, foot, tz, segArc, tierTop - foot, tierDepth + m2u(0.3), benchColor, yaw);
      if (tierTop > peakY) peakY = tierTop;
    }
  }

  // 3. Radial stone stairways (klimakes) dividing the cavea into five seating wedges (kerkides).
  for (const frac of [-0.72, -0.36, 0, 0.36, 0.72]) {
    const theta = frac * arcHalf;
    for (let ti = 0; ti < tiers; ti++) {
      const r = innerR + ((ti + 0.5) / tiers) * (outerR - innerR);
      const [sx, sz] = local2(f, Math.sin(theta) * r, orchT + uphill * Math.cos(theta) * r * 0.92);
      const stepTop = Math.max(orchY + m2u(0.75) + (ti / (tiers - 1)) * riseTotal, groundYAt(map, sx, sz) + m2u(1.0));
      m.box(sx, stepTop - m2u(0.6), sz, m2u(1.1), m2u(0.72), tierDepth + m2u(0.25), L.marbleShade, f.yaw - theta * uphill);
    }
  }

  // 4. Flanking ashlar analemma retaining walls framing the east and west parodoi wings.
  for (const side of [-1, 1] as const) {
    const wallSteps = 5;
    for (let i = 0; i < wallSteps; i++) {
      const frac = (i + 0.5) / wallSteps;
      const r = innerR + frac * (outerR - innerR);
      const [wx, wz] = local2(f, side * r, orchT - uphill * m2u(1.6));
      const gHere = groundYAt(map, wx, wz);
      const wallTop = Math.max(orchY + m2u(1.2) + frac * riseTotal * 0.85, gHere + m2u(1.2));
      const foot = Math.min(orchY - m2u(1.2), gHere - m2u(2.2));
      m.box(wx, foot, wz, (outerR - innerR) / wallSteps + 0.25, wallTop - foot, m2u(2.0), L.limestone, f.yaw);
    }
  }

  // 5. Classical skene stage house with projecting paraskenia wings, Doric proskenion & three stage portals.
  const skeneT = orchT + downhill * (orchR + m2u(4.4));
  const [sx, sz] = local2(f, 0, skeneT);
  const skeneFoot = Math.min(orchY - m2u(1.5), groundYAt(map, sx, sz) - m2u(2.0));
  const skeneTop = orchY + m2u(5.4);
  m.box(sx, skeneFoot, sz, m2u(24), skeneTop - skeneFoot, m2u(6.4), L.limestone, f.yaw);
  for (const sOff of [-m2u(6.5), 0, m2u(6.5)]) {
    const [dx, dz] = local2(f, sOff, skeneT + uphill * m2u(3.26));
    m.box(dx, orchY, dz, sOff === 0 ? m2u(2.4) : m2u(1.6), sOff === 0 ? m2u(3.6) : m2u(2.9), m2u(0.24), L.bronzeDark, f.yaw);
  }
  colonnadeRow(
    m, local2(f, -m2u(10.5), skeneT + uphill * m2u(3.7)), local2(f, m2u(10.5), skeneT + uphill * m2u(3.7)),
    8, orchY, m2u(4.2), m2u(0.28), "doric", L.marble, 8,
  );
  // Projecting paraskenia side wings framing the classical acting terrace.
  for (const side of [-1, 1] as const) {
    const pRing = localRect(f, side * m2u(10.2), side * m2u(14.8), skeneT - m2u(3.2), skeneT + uphill * m2u(6.2));
    prism(m, pRing, skeneFoot, skeneTop, L.limestone, L.limestoneDark);
    pedimentRoof(m, pRing, skeneTop, m2u(1.2), L.terracotta, L.limestone, {
      acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
    });
  }
  const skeneRing = localRect(f, -m2u(12.2), m2u(12.2), skeneT - m2u(3.4), skeneT + m2u(3.4));
  pedimentRoof(m, skeneRing, skeneTop, m2u(1.8), L.terracotta, L.limestone, {
    acroteria: false, sculptures: false, tympanumColor: L.redFrieze, ribColor: L.terracottaRib,
  });
  return peakY + m2u(0.8);
}

/**
 * Odeion of Pericles (c. 435 BC): square hypostyle music hall modeled on the tent of Xerxes, with stepped
 * crepidoma, perimeter Doric colonnade, polychrome entablature, ribbed pyramidal terracotta roof & clerestory lantern.
 */
export function drawOdeion(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [], f = frameOf(outer);
  const { baseY, skirtY } = landmarkElevation(map, b);
  const styleY = crepidoma(m, outer, baseY, m2u(1.05), 3, L.marbleShade, m2u(0.45), skirtY, L.poros);
  const colH = m2u(5.8), colR = m2u(0.38);
  const hs = f.len / 2 - (colR + m2u(0.25)), ht = f.wid / 2 - (colR + m2u(0.25));
  // Recessed square masonry auditorium core + bronze portals inside perimeter Doric portico.
  prism(m, localRect(f, -f.len * 0.42, f.len * 0.42, -f.wid * 0.42, f.wid * 0.42), styleY, styleY + colH, L.limestone, L.limestone);
  const [wdx, wdz] = local2(f, -f.len * 0.425, 0);
  m.box(wdx, styleY, wdz, m2u(0.35), m2u(4.2), m2u(3.6), L.bronzeDark, f.yaw);
  colonnadeRow(m, local2(f, -hs, -ht), local2(f, hs, -ht), 12, styleY, colH, colR, "doric", L.marble, 8);
  colonnadeRow(m, local2(f, -hs, ht), local2(f, hs, ht), 12, styleY, colH, colR, "doric", L.marble, 8);
  colonnadeRow(m, local2(f, -hs, -ht), local2(f, -hs, ht), 12, styleY, colH, colR, "doric", L.marble, 8);
  colonnadeRow(m, local2(f, hs, -ht), local2(f, hs, ht), 12, styleY, colH, colR, "doric", L.marble, 8);
  const eaveY = doricEntablature(m, outer, styleY + colH, m2u(1.35));
  // Sweeping pyramidal "tent of Xerxes" terracotta roof with raised diagonal hip ribs & crowning clerestory lantern.
  const roofRing = expandRing(outer, m2u(0.95));
  const apex = eaveY + m2u(7.6);
  pyramid(m, roofRing, eaveY, apex, L.terracotta);
  const p3 = (s: number, t: number, y: number): Point3 => { const [x, z] = local2(f, s, t); return [x, y, z]; };
  const rhS = f.len / 2 + m2u(0.95), rhT = f.wid / 2 + m2u(0.95), rw = m2u(0.34);
  for (const [cs, ct] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    m.face([
      p3(cs * rhS - rw, ct * rhT, eaveY + m2u(0.12)), p3(cs * rhS + rw, ct * rhT, eaveY + m2u(0.12)),
      p3(rw * 0.4, 0, apex + m2u(0.1)), p3(-rw * 0.4, 0, apex + m2u(0.1)),
    ], L.terracottaRib, 0.92);
  }
  const lanRing = localRect(f, -m2u(5.2), m2u(5.2), -m2u(5.2), m2u(5.2));
  const lanY = apex - m2u(1.4);
  prism(m, lanRing, lanY, lanY + m2u(1.75), L.bronzeDark, L.marble);
  prism(m, expandRing(lanRing, m2u(0.35)), lanY + m2u(1.45), lanY + m2u(1.85), L.marble, L.marble);
  const lanPeak = lanY + m2u(3.6);
  pyramid(m, expandRing(lanRing, m2u(0.55)), lanY + m2u(1.85), lanPeak, L.terracottaLight);
  lathe(m, f.cx, f.cz, [[m2u(0.35), lanPeak], [m2u(0.5), lanPeak + m2u(0.5)], [0, lanPeak + m2u(1.2)]], 8, L.bronze);
  return lanPeak + m2u(1.2);
}

/** Natural limestone rock crest & olive grove crowning the real DEM Mouseion (Philopappos) and Hill of the Nymphs. */
export function drawAtticHill(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ATHENS_LOOK, outer = b.rings[0] ?? [];
  const { baseY, skirtY } = landmarkElevation(map, b);
  const crest = scaleRing(outer, 0.38);
  const topY = baseY + m2u(2.0);
  prism(m, crest, skirtY, topY, L.rockMid, L.rockLight);
  const pts: Point2[] = [b.centre, [b.centre[0] + 4, b.centre[1] - 3], [b.centre[0] - 4, b.centre[1] + 2]];
  for (const [tx, tz] of pts) precinctOliveTree(m, tx, Math.max(topY, groundYAt(map, tx, tz)), tz, 1.05);
  return topY + m2u(2.4);
}

// Structural deck slabs, under-deck support piers, glazed vertical lift shafts,
// escalator/stair banks and direct inter-platform transfer connections for underground stations.
// Pure layout geometry (no three.js, no DOM).
import { CITY_UNIT } from "@noopolis/model";
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationPlatform, DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY } from "./city-transit-underground-track.ts";

export interface StationLocalTransform {
  readonly cos: number;
  readonly sin: number;
  readonly cx: number;
  readonly cz: number;
  readonly yaw: number;
  toLocal(x: number, z: number): [number, number];
  toWorld(u: number, v: number): [number, number];
  relYaw(worldYaw: number): number;
}

const metres = (m: number): number => m / CITY_UNIT;

const CONCRETE_EDGE = "#bab6ad";
const CONCRETE_SOFFIT = "#8f8c84";
const CONCRETE_PIER = "#9b9890";
const CONCRETE_CAP = "#c6c2b8";
const COLUMN_STEEL = "#4e5a63";
const ESCALATOR_BODY = "#687178";
const ESCALATOR_STEP = "#9fa6ad";
const GLASS_RAIL = "#8cb0c2";
const LIFT_GLASS = "#9cc0d2";
const LIFT_CAB = "#626d75";
const LIFT_GLOW = "#f2e2b6";

/** Returns true if local point `(lx, lz)` lies inside the moving-train envelope of any platform in `avoid`. */
export function hitsPlatformTrack(
  lx: number,
  lz: number,
  avoid: readonly DecodedStationPlatform[],
  tr: StationLocalTransform,
): boolean {
  for (const p of avoid) {
    const [px, pz] = tr.toLocal(p.center[0], p.center[1]);
    const yaw = tr.relYaw(p.yaw);
    const ux = Math.cos(yaw), uz = Math.sin(yaw);
    const nx = -uz, nz = ux;
    const dx = lx - px, dz = lz - pz;
    const along = Math.abs(dx * ux + dz * uz);
    const across = Math.abs(dx * nx + dz * nz);
    const halfLen = metres(p.lengthMetres) * 0.55;
    const trackCenter = metres(p.trackOffsetMetres);
    const halfCar = metres(p.carWidthMetres) * 0.72 + 0.45;
    if (along <= halfLen && Math.abs(across - trackCenter) <= halfCar) return true;
  }
  return false;
}

/** Draws a solid structural flight of stairs or escalators connecting two elevations in plan coordinates. */
export function drawEscalatorFlight(
  m: CitySolids,
  ax: number,
  az: number,
  ay: number,
  bx: number,
  bz: number,
  by: number,
  width: number,
  isEscalator: boolean,
): void {
  const dx = bx - ax, dz = bz - az, run = Math.hypot(dx, dz);
  if (run < 0.25) return;
  const yaw = Math.atan2(dz, dx);
  const steps = Math.max(6, Math.min(14, Math.round(run * 2.4)));
  const stepLen = run / steps;
  const nx = -dz / run, nz = dx / run;
  const risePerStep = Math.abs(by - ay) / steps;

  // Top and bottom structural landing thresholds anchoring the flight to both levels.
  const dirX = dx / run, dirZ = dz / run;
  m.box(ax - dirX * 0.35, ay - 0.16, az - dirZ * 0.35, 0.75, 0.18, width + 0.26, CONCRETE_EDGE, yaw);
  m.box(bx + dirX * 0.35, by - 0.16, bz + dirZ * 0.35, 0.75, 0.18, width + 0.26, CONCRETE_EDGE, yaw);

  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sx = ax + dx * t, sz = az + dz * t;
    const sy = ay + (by - ay) * t;
    // Solid sloped stair/escalator truss soffit beneath every tread so flights read as solid structure.
    const trussH = risePerStep + 0.24;
    m.box(sx, sy - trussH, sz, stepLen * 1.15, trussH, width + 0.12, CONCRETE_SOFFIT, yaw);
    m.box(sx, sy - 0.06, sz, stepLen * 1.06, 0.08, width - 0.04, i % 2 ? ESCALATOR_STEP : ESCALATOR_BODY, yaw);
  }
  const railColor = isEscalator ? GLASS_RAIL : COLUMN_STEEL;
  const segs = Math.max(4, Math.min(8, Math.round(run * 1.1)));
  for (const side of [-1, 1]) {
    for (let s = 0; s < segs; s++) {
      const t = (s + 0.5) / segs;
      const rx = ax + dx * t + nx * side * (width / 2 + 0.07);
      const rz = az + dz * t + nz * side * (width / 2 + 0.07);
      const ry = ay + (by - ay) * t;
      m.box(rx, ry, rz, run / segs + 0.10, 0.42, 0.08, railColor, yaw);
      m.box(rx, ry + 0.42, rz, run / segs + 0.10, 0.06, 0.10, COLUMN_STEEL, yaw);
    }
  }
}

/** Draws a structural concrete deck slab + under-deck support piers for a platform hall above the pit floor. */
export function drawPlatformSubstructure(
  m: CitySolids,
  plat: DecodedStationPlatform,
  tr: StationLocalTransform,
  baseY: number,
  cutFloorY: number,
  deeperPlatforms: readonly DecodedStationPlatform[],
): void {
  const [lx, lz] = tr.toLocal(plat.center[0], plat.center[1]);
  const yaw = tr.relYaw(plat.yaw);
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  const nx = -uz, nz = ux;
  const len = metres(plat.lengthMetres) + 1.4;
  const hallHalfW = metres(plat.trackOffsetMetres + plat.carWidthMetres * 0.68);
  const hallW = hallHalfW * 2;
  const railY = platformRailY(plat.depthMetres);
  const deckTop = railY - 0.14 - baseY;
  const deckThick = 0.30;
  const deckBot = deckTop - deckThick;

  // Full-width structural concrete deck slab + bright architectural side edge beams.
  m.box(lx, deckBot, lz, len, deckThick, hallW, CONCRETE_SOFFIT, yaw);
  for (const side of [-1, 1]) {
    const ex = lx + nx * side * (hallHalfW + 0.06), ez = lz + nz * side * (hallHalfW + 0.06);
    m.box(ex, deckBot - 0.04, ez, len + 0.1, deckThick + 0.08, 0.22, CONCRETE_EDGE, yaw);
  }

  // Under-deck structural pier columns descending to the cut floor so upper levels never float.
  const drop = deckBot - cutFloorY;
  if (drop <= 0.18) return;

  const pierRows = Math.max(4, Math.min(8, Math.round(len / 8.5)));
  const lateralOffsets = [-hallHalfW * 0.86, 0, hallHalfW * 0.86];
  for (let i = 0; i < pierRows; i++) {
    const along = -len * 0.44 + (i / Math.max(1, pierRows - 1)) * (len * 0.88);
    // Transverse concrete transfer beam under the deck at each pier bent.
    const bx = lx + ux * along, bz = lz + uz * along;
    m.box(bx, deckBot - 0.26, bz, 0.46, 0.26, hallW + 0.12, CONCRETE_CAP, yaw);
    for (const off of lateralOffsets) {
      const px = bx + nx * off, pz = bz + nz * off;
      if (hitsPlatformTrack(px, pz, deeperPlatforms, tr)) continue;
      m.box(px, cutFloorY, pz, 0.44, drop, 0.44, CONCRETE_PIER, yaw);
      m.box(px, cutFloorY, pz, 0.64, 0.16, 0.64, CONCRETE_EDGE, yaw);
    }
  }
}

/** Draws continuous glazed vertical lift shafts at mapped wheelchair-accessible entrances. */
export function drawMappedLiftShafts(
  m: CitySolids,
  station: DecodedUndergroundStation,
  tr: StationLocalTransform,
  baseY: number,
  cutFloorY: number,
  mezCenter: readonly [number, number],
  mezSpan: readonly [number, number],
  visiblePlatforms: readonly DecodedStationPlatform[],
  platformRise: number,
): void {
  const accent = station.signAccent ?? "#005aa0";
  const topY = GROUND_Y - baseY;
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres) - baseY;
  const shaftH = topY - cutFloorY;
  if (shaftH < 0.6) return;

  for (const ent of station.entrances) {
    if (!ent.wheelchair) continue;
    const [ex, ez] = tr.toLocal(ent.at[0], ent.at[1]);
    const eYaw = tr.relYaw(ent.yaw);
    const ux = Math.cos(eYaw), uz = Math.sin(eYaw);
    const vx = -uz, vz = ux;
    // Match the exact street-level lift pavilion offset used in drawStreetEntrance().
    const sx = ex + ux * 0.25 + vx * (1.65 / 2 + 1.12);
    const sz = ez + uz * 0.25 + vz * (1.65 / 2 + 1.12);
    const shaftSize = 1.28;

    // Glazed shaft core + four structural steel corner mullions running full depth.
    m.box(sx, cutFloorY, sz, shaftSize * 0.82, shaftH, shaftSize * 0.82, LIFT_GLASS, eYaw);
    const hs = shaftSize * 0.48;
    for (const su of [-1, 1]) {
      for (const sv of [-1, 1]) {
        const mx = sx + ux * su * hs + vx * sv * hs;
        const mz = sz + uz * su * hs + vz * sv * hs;
        m.box(mx, cutFloorY, mz, 0.12, shaftH, 0.12, COLUMN_STEEL, eYaw);
      }
    }
    // Concrete landing collars at every visible station level depth.
    for (const lvl of station.levels) {
      const ly = GROUND_Y - metres(lvl.depthMetres) - baseY;
      if (ly < cutFloorY - 0.1 || ly > topY - 0.2) continue;
      m.box(sx, ly - 0.10, sz, shaftSize + 0.36, 0.14, shaftSize + 0.36, CONCRETE_EDGE, eYaw);
    }
    // Elevator cab visible inside the shaft with illuminated interior strip.
    const cabY = Math.max(cutFloorY + 0.3, Math.min(topY - 1.4, (mezY + cutFloorY) * 0.5));
    m.box(sx, cabY, sz, shaftSize * 0.72, 0.92, shaftSize * 0.72, LIFT_CAB, eYaw);
    m.box(sx, cabY + 0.76, sz, shaftSize * 0.76, 0.10, shaftSize * 0.76, illuminated(LIFT_GLOW, true), eYaw);
    m.box(sx, mezY + 1.15, sz, shaftSize + 0.16, 0.16, shaftSize + 0.16, accent, eYaw);

    // Concrete access landing bridge linking the lift shaft to the Ticket Hall concourse.
    const [mcx, mcz] = mezCenter, [msu, msv] = mezSpan;
    const landX = Math.max(mcx - msu * 0.45, Math.min(mcx + msu * 0.45, sx));
    const landZ = Math.max(mcz - msv * 0.45, Math.min(mcz + msv * 0.45, sz));
    const bdx = landX - sx, bdz = landZ - sz, blen = Math.hypot(bdx, bdz);
    if (blen > 0.6 && blen <= 16) {
      const byaw = Math.atan2(bdz, bdx);
      const midX = (sx + landX) / 2, midZ = (sz + landZ) / 2;
      const bnx = -bdz / blen, bnz = bdx / blen;
      m.box(midX, mezY - 0.18, midZ, blen, 0.20, 1.55, CONCRETE_EDGE, byaw);
      for (const side of [-1, 1]) {
        m.box(midX + bnx * side * 0.72, mezY + 0.02, midZ + bnz * side * 0.72, blen, 0.40, 0.08, GLASS_RAIL, byaw);
        m.box(midX + bnx * side * 0.72, mezY + 0.42, midZ + bnz * side * 0.72, blen, 0.06, 0.10, COLUMN_STEEL, byaw);
      }
      if (mezY - 0.18 - cutFloorY > 0.3) {
        m.box(midX, cutFloorY, midZ, 0.34, mezY - 0.18 - cutFloorY, 0.34, CONCRETE_PIER, byaw);
      }
    }

    // Also link the lift shaft at platform level to any visible platform within 14 units.
    for (const p of visiblePlatforms) {
      const [px, pz] = tr.toLocal(p.center[0], p.center[1]);
      const pYaw = tr.relYaw(p.yaw);
      const pux = Math.cos(pYaw), puz = Math.sin(pYaw);
      const halfL = metres(p.lengthMetres) * 0.44;
      const proj = Math.max(-halfL, Math.min(halfL, (sx - px) * pux + (sz - pz) * puz));
      const tx = px + pux * proj, tz = pz + puz * proj;
      const d = Math.hypot(tx - sx, tz - sz);
      const pTop = platformRailY(p.depthMetres) + platformRise - baseY;
      if (d > 0.8 && d <= 13 && pTop >= cutFloorY - 0.05) {
        const lyaw = Math.atan2(tz - sz, tx - sx);
        m.box((sx + tx) / 2, pTop - 0.16, (sz + tz) / 2, d, 0.18, 1.45, CONCRETE_EDGE, lyaw);
      }
    }
  }
}

/** Draws direct inter-platform transfer stairs, escalators and bridges between stacked platform levels. */
export function drawPlatformTransfers(
  m: CitySolids,
  visiblePlatforms: readonly DecodedStationPlatform[],
  tr: StationLocalTransform,
  baseY: number,
  cutFloorY: number,
  platformRise: number,
): void {
  const byDepth = [...visiblePlatforms].sort((a, b) => a.depthMetres - b.depthMetres);
  const linkedPairs = new Set<string>();
  for (let i = 0; i < byDepth.length; i++) {
    const upper = byDepth[i]!;
    const [ux0, uz0] = tr.toLocal(upper.center[0], upper.center[1]);
    const uYaw = tr.relYaw(upper.yaw);
    const udx = Math.cos(uYaw), udz = Math.sin(uYaw);
    const uHalf = metres(upper.lengthMetres) * 0.42;
    const uTop = platformRailY(upper.depthMetres) + platformRise - baseY;

    for (let j = i + 1; j < byDepth.length; j++) {
      const lower = byDepth[j]!;
      if (lower.depthMetres - upper.depthMetres < 1.8) continue;
      const pairKey = `${upper.lineId}->${lower.lineId}`;
      const [lx0, lz0] = tr.toLocal(lower.center[0], lower.center[1]);
      const lYaw = tr.relYaw(lower.yaw);
      const ldx = Math.cos(lYaw), ldz = Math.sin(lYaw);
      const lHalf = metres(lower.lengthMetres) * 0.42;
      const lTop = platformRailY(lower.depthMetres) + platformRise - baseY;

      // Solve closest points on the two platform spines in 2D.
      const det = udx * (-ldz) - udz * (-ldx);
      let sU = 0, sL = 0;
      if (Math.abs(det) > 0.25) {
        const rhsX = lx0 - ux0, rhsZ = lz0 - uz0;
        sU = Math.max(-uHalf, Math.min(uHalf, (rhsX * (-ldz) - rhsZ * (-ldx)) / det));
        sL = Math.max(-lHalf, Math.min(lHalf, (udx * rhsZ - udz * rhsX) / det));
      } else {
        sU = Math.max(-uHalf, Math.min(uHalf, (lx0 - ux0) * udx + (lz0 - uz0) * udz));
        sL = Math.max(-lHalf, Math.min(lHalf, (ux0 - lx0) * ldx + (uz0 - lz0) * ldz));
      }
      const ax = ux0 + udx * sU, az = uz0 + udz * sU;
      const bx = lx0 + ldx * sL, bz = lz0 + ldz * sL;
      const gap = Math.hypot(bx - ax, bz - az);

      if (gap <= 1.2) {
        // Crossing platforms (e.g. U2 directly over U5): drop an escalator bank along the lower platform spine.
        const run = Math.min(6.4, Math.max(3.8, (uTop - lTop) * 2.1));
        const sign = (sL >= 0 ? -1 : 1);
        const footX = bx + ldx * sign * run, footZ = bz + ldz * sign * run;
        drawEscalatorFlight(m, ax, az, uTop, footX, footZ, lTop, 1.35, true);
        // Support column framing the transfer stairhead down to lower platform.
        m.box(ax, lTop, az, 0.34, uTop - lTop, 0.34, COLUMN_STEEL, lYaw);
        linkedPairs.add(pairKey);
      } else if (gap <= 18 && !linkedPairs.has(pairKey)) {
        // Orthogonal adjacent platforms (e.g. U8 beside U5's west end): bridge from upper deck + escalator down to lower platform.
        const dirX = (bx - ax) / gap, dirZ = (bz - az) / gap;
        const flightRun = Math.min(gap - 1.5, Math.max(4.0, (uTop - lTop) * 2.2));
        const bridgeLen = Math.max(0, gap - flightRun);
        const stairTopX = ax + dirX * bridgeLen, stairTopZ = az + dirZ * bridgeLen;
        if (bridgeLen > 0.6) {
          const bYaw = Math.atan2(dirZ, dirX);
          const mx = (ax + stairTopX) / 2, mz = (az + stairTopZ) / 2;
          const bnx = -dirZ, bnz = dirX;
          m.box(mx, uTop - 0.20, mz, bridgeLen + 0.4, 0.22, 2.2, CONCRETE_EDGE, bYaw);
          for (const side of [-1, 1]) {
            m.box(mx + bnx * side * 1.02, uTop + 0.02, mz + bnz * side * 1.02, bridgeLen + 0.3, 0.42, 0.08, GLASS_RAIL, bYaw);
            m.box(mx + bnx * side * 1.02, uTop + 0.44, mz + bnz * side * 1.02, bridgeLen + 0.3, 0.06, 0.10, COLUMN_STEEL, bYaw);
          }
          if (uTop - 0.20 - cutFloorY > 0.3) {
            m.box(stairTopX, cutFloorY, stairTopZ, 0.40, uTop - 0.20 - cutFloorY, 0.40, CONCRETE_PIER, bYaw);
          }
        }
        drawEscalatorFlight(m, stairTopX, stairTopZ, uTop, bx, bz, lTop, 1.45, true);
        linkedPairs.add(pairKey);
      }
    }
  }
}

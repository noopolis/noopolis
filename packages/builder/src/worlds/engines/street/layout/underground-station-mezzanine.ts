// Pure layout builder for an underground rapid-transit station's mezzanine / ticket hall,
// escalators, street entrance stairs, ticket machines / validators (or turnstile gates), and info booth.
import { CITY_UNIT } from "@noopolis/model";
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { FloorFixtures } from "../../../shared/layout/place-frame.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY } from "./city-transit-underground-track.ts";

const metres = (m: number): number => m / CITY_UNIT;

const GRANITE = "#dad6cc";
const TERRAZZO = "#dad6cc";
const TERRAZZO_BAND = "#c2bdb0";
const SLAB_EDGE = "#64686e";
const COLUMN_STEEL = "#525e66";
const ESCALATOR_BODY = "#636c73";
const ESCALATOR_STEP = "#969da4";
const GLASS_RAIL = "#84a8ba";
const TICKET_YELLOW = "#e8be2c";
const VALIDATOR_RED = "#c84638";
const GATE_BODY = "#737b82";
const GATE_LIGHT = "#4ad470";
const INFO_BOOTH = "#2c5680";
const SIGN_TEXT = "#f2f6fa";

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

export function stationLocalTransform(station: DecodedUndergroundStation): StationLocalTransform {
  const [cx, cz] = station.center;
  const cos = Math.cos(station.yaw), sin = Math.sin(station.yaw);
  return {
    cos, sin, cx, cz, yaw: station.yaw,
    toLocal(x: number, z: number): [number, number] {
      const dx = x - cx, dz = z - cz;
      return [cos * dx + sin * dz, -sin * dx + cos * dz];
    },
    toWorld(u: number, v: number): [number, number] {
      return [cx + cos * u - sin * v, cz + sin * u + cos * v];
    },
    relYaw: (worldYaw: number): number => worldYaw - station.yaw,
  };
}

export function footprintLocalBounds(station: DecodedUndergroundStation, tr: StationLocalTransform) {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of station.footprint) {
    const [u, v] = tr.toLocal(x, z);
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  return { minU, maxU, minV, maxV };
}

interface MezzanineRect {
  readonly cx: number;
  readonly cz: number;
  readonly spanU: number;
  readonly spanV: number;
  readonly minU: number;
  readonly maxU: number;
  readonly minV: number;
  readonly maxV: number;
}

function computeMezzanineRect(station: DecodedUndergroundStation, tr: StationLocalTransform, cutOverDeep: boolean): MezzanineRect {
  const fp = footprintLocalBounds(station, tr);
  let u0 = fp.minU + 0.8, u1 = fp.maxU - 0.8, v0 = fp.minV + 0.8, v1 = fp.maxV - 0.8;
  const midU = (u0 + u1) / 2;
  for (const p of station.platforms) {
    const isShallow = p.depthMetres <= station.mezzanineDepthMetres + 2.5;
    const isCrossMid = cutOverDeep && Math.abs(Math.sin(tr.relYaw(p.yaw))) > 0.65 && p.depthMetres < station.depthMetres - 2.0;
    if (!isShallow && !isCrossMid) continue;
    const [pu, pv] = tr.toLocal(p.center[0], p.center[1]);
    const ry = tr.relYaw(p.yaw);
    const hl = metres(p.lengthMetres) * 0.5, hw = metres(p.widthMetres / 2 + p.trackOffsetMetres + p.carWidthMetres * 0.65);
    const extU = Math.abs(Math.cos(ry)) * hl + Math.abs(Math.sin(ry)) * hw;
    const extV = Math.abs(Math.sin(ry)) * hl + Math.abs(Math.cos(ry)) * hw;
    if (extU < (u1 - u0) * 0.55) {
      if (pu > midU) u1 = Math.min(u1, pu - extU - 0.8);
      else u0 = Math.max(u0, pu + extU + 0.8);
    } else if (extV < (v1 - v0) * 0.55) {
      const midV = (v0 + v1) / 2;
      if (pv > midV) v1 = Math.min(v1, pv - extV - 0.8);
      else v0 = Math.max(v0, pv + extV + 0.8);
    }
  }
  if (u1 - u0 < 6) { u0 = fp.minU + 1.2; u1 = fp.maxU - 1.2; }
  if (cutOverDeep) {
    let deepMinV = v1;
    for (const p of station.platforms) {
      if (p.depthMetres < station.depthMetres - 2.5) continue;
      const [, pv] = tr.toLocal(p.center[0], p.center[1]);
      const ry = tr.relYaw(p.yaw);
      const extV = Math.abs(Math.sin(ry)) * metres(p.lengthMetres) * 0.5 + Math.abs(Math.cos(ry)) * metres(p.widthMetres / 2 + p.trackOffsetMetres);
      deepMinV = Math.min(deepMinV, pv - extV - 1.0);
    }
    const maxGalleryV = Math.max(v0 + 7.0, Math.min(v0 + (v1 - v0) * 0.38, deepMinV));
    v1 = Math.min(v1, maxGalleryV);
  }
  return { cx: (u0 + u1) / 2, cz: (v0 + v1) / 2, spanU: Math.max(4, u1 - u0), spanV: Math.max(4, v1 - v0), minU: fp.minU, maxU: fp.maxU, minV: fp.minV, maxV: fp.maxV };
}

/** World-space bounds of the stepped-back mezzanine slab so circulating riders stay strictly on the concourse. */
export function stationMezzanineBox(station: DecodedUndergroundStation) {
  const tr = stationLocalTransform(station);
  const r = computeMezzanineRect(station, tr, true);
  return { center: tr.toWorld(r.cx, r.cz), spanU: r.spanU, spanV: r.spanV, yaw: station.yaw };
}

/** Draws a diagonal flight of stairs or escalators connecting two elevations in plan coordinates. */
function drawEscalatorFlight(
  m: CitySolids,
  ax: number, az: number, ay: number,
  bx: number, bz: number, by: number,
  width: number,
  isEscalator: boolean,
): void {
  const dx = bx - ax, dz = bz - az, run = Math.hypot(dx, dz);
  if (run < 0.2) return;
  const yaw = Math.atan2(dz, dx);
  const steps = Math.max(5, Math.min(12, Math.round(run * 2.2)));
  const stepLen = run / steps;
  const nx = -dz / run, nz = dx / run;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sx = ax + dx * t, sz = az + dz * t;
    const sy = ay + (by - ay) * t;
    const treadH = Math.max(0.10, Math.abs(by - ay) / steps + 0.08);
    m.box(sx, sy - treadH * 0.5, sz, stepLen * 1.08, treadH, width, i % 2 ? ESCALATOR_STEP : ESCALATOR_BODY, yaw);
  }
  const railColor = isEscalator ? GLASS_RAIL : COLUMN_STEEL;
  for (const side of [-1, 1]) {
    const segs = 4;
    for (let s = 0; s < segs; s++) {
      const t = (s + 0.5) / segs;
      const rx = ax + dx * t + nx * side * (width / 2 + 0.05);
      const rz = az + dz * t + nz * side * (width / 2 + 0.05);
      const ry = ay + (by - ay) * t + 0.14;
      m.box(rx, ry, rz, run / segs + 0.08, 0.44, 0.07, railColor, yaw);
    }
  }
}

/** Draws the mezzanine / ticket hall concourse, escalators, ticket machines/validators or turnstiles, and info booth. */
export function drawUndergroundMezzanine(
  m: CitySolids,
  station: DecodedUndergroundStation,
  tr: StationLocalTransform,
  baseY: number,
  cutOverDeep: boolean,
  maxVisibleDepth: number,
  platformRise: number,
  labels: FloorFixtures["labels"],
): void {
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres) - baseY;
  const ceilingH = metres(station.mezzanineDepthMetres) - 0.22;
  const accent = station.signAccent ?? "#005aa0";
  const r = computeMezzanineRect(station, tr, cutOverDeep);
  const { cx, cz: slabZ, spanU: slabU, spanV: slabV, minU, maxU, minV, maxV } = r;

  // Structural concrete slab cross-section + bright terrazzo concourse paving.
  m.box(cx, mezY - 0.22, slabZ, slabU, 0.20, slabV, SLAB_EDGE);
  m.box(cx, mezY - 0.02, slabZ, slabU - 0.12, 0.05, slabV - 0.12, TERRAZZO);
  m.box(cx, mezY + 0.03, slabZ, slabU * 0.86, 0.015, 0.95, TERRAZZO_BAND);

  // Structural columns along the concourse perimeter.
  const cols = Math.max(3, Math.min(5, Math.round(slabU / 6)));
  for (let i = 0; i < cols; i++) {
    const px = cx - slabU * 0.38 + (i / Math.max(1, cols - 1)) * (slabU * 0.76);
    m.box(px, mezY + 0.03, slabZ - slabV * 0.34, 0.24, ceilingH * 0.78, 0.24, COLUMN_STEEL);
    m.box(px, mezY + 0.03, slabZ + slabV * 0.34, 0.24, ceilingH * 0.78, 0.24, COLUMN_STEEL);
  }

  // Station information kiosk booth with illuminated header band.
  const boothX = cx - slabU * 0.18, boothZ = slabZ - slabV * 0.10;
  m.box(boothX, mezY + 0.03, boothZ, 3.0, 0.92, 1.55, INFO_BOOTH);
  m.box(boothX, mezY + 0.95, boothZ, 3.1, 0.08, 1.65, GRANITE);
  m.box(boothX, mezY + 1.03, boothZ, 2.7, 0.52, 1.35, GLASS_RAIL);
  m.box(boothX, mezY + 1.55, boothZ, 3.15, 0.24, 1.70, accent);
  m.box(boothX, mezY + 1.60, boothZ + 0.87, 2.1, 0.12, 0.04, illuminated(SIGN_TEXT, true));

  // Ticket machines & validators (proof-of-payment) OR turnstile gate row (gated networks).
  const rowX = cx + slabU * 0.16, rowZ = slabZ - slabV * 0.06;
  if (station.hasTurnstiles) {
    for (let i = -3; i <= 3; i++) {
      m.box(rowX + i * 0.68, mezY + 0.03, rowZ, 0.20, 0.56, 0.72, GATE_BODY);
      m.box(rowX + i * 0.68, mezY + 0.59, rowZ + 0.34, 0.14, 0.06, 0.06, illuminated(GATE_LIGHT, true));
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const mx = rowX + (i - 1.5) * 0.92;
      m.box(mx, mezY + 0.03, rowZ - 0.5, 0.50, 1.0, 0.38, TICKET_YELLOW);
      m.box(mx, mezY + 0.58, rowZ - 0.30, 0.34, 0.26, 0.03, illuminated("#dcecf8"));
      m.box(mx, mezY + 0.03, rowZ + 0.60, 0.16, 0.62, 0.16, VALIDATOR_RED);
      m.box(mx, mezY + 0.65, rowZ + 0.60, 0.20, 0.18, 0.20, TICKET_YELLOW);
    }
  }

  // Line-colour wayfinding gantry hanging over the mezzanine stairhead.
  const uniqueLines = [...new Map(station.platforms.map((p) => [p.lineId, p])).values()];
  m.box(cx, mezY + 1.38, slabZ + slabV * 0.26, 4.0, 0.34, 0.16, accent);
  uniqueLines.forEach((p, idx) => {
    const bx = cx - 1.15 + idx * 1.15;
    m.box(bx, mezY + 1.42, slabZ + slabV * 0.35, 0.68, 0.24, 0.05, illuminated(p.colour, true));
  });

  // Escalators & stairs descending from street entrances into the mezzanine (only entrances over/beside the concourse).
  const streetY = GROUND_Y - baseY;
  for (const ent of station.entrances) {
    const [ex, ez] = tr.toLocal(ent.at[0], ent.at[1]);
    if (ex < minU - 2 || ex > maxU + 2 || ez < minV - 2 || ez > maxV + 2) continue;
    const landX = Math.max(cx - slabU * 0.42, Math.min(cx + slabU * 0.42, ex));
    const landZ = Math.max(slabZ - slabV * 0.36, Math.min(slabZ + slabV * 0.36, ez));
    const dx = ex - landX, dz = ez - landZ, run = Math.hypot(dx, dz);
    if (run > 9.5) continue;
    const sx = run > 1.2 ? landX + (dx / run) * Math.min(run, 5.2) : landX + Math.cos(tr.relYaw(ent.yaw)) * 3.2;
    const sz = run > 1.2 ? landZ + (dz / run) * Math.min(run, 5.2) : landZ + Math.sin(tr.relYaw(ent.yaw)) * 3.2;
    drawEscalatorFlight(m, sx, sz, streetY, landX, landZ, mezY + 0.04, 1.1, false);
  }

  // Escalator banks descending from the mezzanine edge down to each visible deeper platform below (realistic 30° slope).
  for (const p of station.platforms) {
    if (p.depthMetres <= station.mezzanineDepthMetres + 1.8 || p.depthMetres > maxVisibleDepth) continue;
    const [px, pz] = tr.toLocal(p.center[0], p.center[1]);
    const pYaw = tr.relYaw(p.yaw);
    const pux = Math.cos(pYaw), puz = Math.sin(pYaw);
    const halfLen = metres(p.lengthMetres) * 0.38;
    const pTop = platformRailY(p.depthMetres) + platformRise - baseY;
    // Pick the point on the platform spine nearest to the mezzanine edge so the escalator drops cleanly without spanning empty space.
    const edgeX = Math.max(cx - slabU * 0.40, Math.min(cx + slabU * 0.40, px));
    const edgeZ = Math.max(slabZ - slabV * 0.40, Math.min(slabZ + slabV * 0.40, pz));
    const proj = Math.max(-halfLen, Math.min(halfLen, (edgeX - px) * pux + (edgeZ - pz) * puz));
    const botX = px + pux * proj, botZ = pz + puz * proj;
    const topX = Math.max(cx - slabU * 0.42, Math.min(cx + slabU * 0.42, botX));
    const topZ = Math.max(slabZ - slabV * 0.42, Math.min(slabZ + slabV * 0.42, botZ));
    const edx = botX - topX, edz = botZ - topZ, erun = Math.hypot(edx, edz);
    if (erun > 12) continue;
    const targetRun = Math.max(3.6, Math.min(7.2, erun || 4.8));
    const dirX = erun > 0.2 ? edx / erun : 0, dirZ = erun > 0.2 ? edz / erun : 1;
    drawEscalatorFlight(m, topX, topZ, mezY + 0.02, topX + dirX * targetRun, topZ + dirZ * targetRun, pTop, 1.35, true);
  }

  labels.push({ name: `Ticket Hall (-${station.mezzanineDepthMetres.toFixed(1)} m)`, at: [boothX, mezY + 2.0, boothZ] });
}

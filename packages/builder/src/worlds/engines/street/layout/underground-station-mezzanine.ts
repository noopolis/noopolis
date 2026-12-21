// Pure layout builder for an underground rapid-transit station's mezzanine / ticket hall,
// under-slab support columns, escalators, street entrance stairs, ticket machines / validators (or turnstile gates), and info booth.
import { CITY_UNIT } from "@noopolis/model";
import { illuminated, placeFixture, type CitySolids } from "../../../shared/layout/index.ts";
import type { FloorFixtures } from "../../../shared/layout/index.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationPlatform, DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY } from "./city-transit-underground-track.ts";
import { drawEscalatorFlight, hitsPlatformTrack, type StationLocalTransform } from "./underground-station-structure.ts";

export type { StationLocalTransform };

const metres = (m: number): number => m / CITY_UNIT;

const GRANITE = "#dad6cc";
const TERRAZZO = "#dbd7cd";
const TERRAZZO_BAND = "#c2bdb0";
const SLAB_EDGE = "#b4b0a7";
const SLAB_SOFFIT = "#8d8a82";
const CONCOURSE_CURB = "#c9c4b8";
const PIER_CONCRETE = "#9a978f";
const COLUMN_STEEL = "#4e5a63";
const GLASS_RAIL = "#8cb0c2";
const TICKET_YELLOW = "#e8be2c";
const VALIDATOR_RED = "#c84638";
const GATE_BODY = "#737b82";
const GATE_LIGHT = "#4ad470";
const INFO_BOOTH = "#2c5680";
const SIGN_TEXT = "#f2f6fa";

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

export interface MezzanineRect {
  readonly cx: number;
  readonly cz: number;
  readonly spanU: number;
  readonly spanV: number;
  readonly minU: number;
  readonly maxU: number;
  readonly minV: number;
  readonly maxV: number;
}

/**
 * Computes the real central concourse / ticket hall footprint in station-local coordinates.
 * Always sits inside the transfer zone between flanking platform halls (never covering the whole pit),
 * and steps back clear of the deepest platform hall when deeper levels are opened beneath it.
 */
export function computeMezzanineRect(
  station: DecodedUndergroundStation,
  tr: StationLocalTransform,
  cutOverDeep: boolean,
): MezzanineRect {
  const fp = footprintLocalBounds(station, tr);
  // Inset well inside the outer earth retaining walls so cut earth strata read clearly all around the Ticket Hall.
  let u0 = fp.minU + 3.2, u1 = fp.maxU - 3.2;
  let v0 = fp.minV + 4.0, v1 = fp.maxV - 4.0;
  const midU = (u0 + u1) / 2;

  // Always keep flanking orthogonal platform halls (e.g. U2, U8) clear of the central Ticket Hall footprint.
  for (const p of station.platforms) {
    const isShallow = p.depthMetres <= station.mezzanineDepthMetres + 2.5;
    const isCrossMid = Math.abs(Math.sin(tr.relYaw(p.yaw))) > 0.65 && p.depthMetres < station.depthMetres - 2.0;
    if (!isShallow && !isCrossMid) continue;
    const [pu, pv] = tr.toLocal(p.center[0], p.center[1]);
    const ry = tr.relYaw(p.yaw);
    const hl = metres(p.lengthMetres) * 0.5;
    const hw = metres(p.widthMetres / 2 + p.trackOffsetMetres + p.carWidthMetres * 0.65);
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
  if (u1 - u0 < 8) { u0 = fp.minU + 4.5; u1 = fp.maxU - 4.5; }

  // Find the deepest platform hall's V band so we know where the central concourse sits relative to it.
  let deepMinV = v1, deepMaxV = v0;
  for (const p of station.platforms) {
    if (p.depthMetres < station.depthMetres - 2.5) continue;
    const [, pv] = tr.toLocal(p.center[0], p.center[1]);
    const ry = tr.relYaw(p.yaw);
    const extV = Math.abs(Math.sin(ry)) * metres(p.lengthMetres) * 0.5
      + Math.abs(Math.cos(ry)) * metres(p.widthMetres / 2 + p.trackOffsetMetres);
    deepMinV = Math.min(deepMinV, pv - extV - 0.8);
    deepMaxV = Math.max(deepMaxV, pv + extV + 0.8);
  }

  if (cutOverDeep) {
    // When lower levels are open, step the Ticket Hall back cleanly beside the deep platform hall so nothing underneath is obscured.
    const maxGalleryV = Math.max(v0 + 8.0, Math.min(v0 + (v1 - v0) * 0.40, deepMinV));
    v1 = Math.min(v1, maxGalleryV);
  } else {
    // On the Ticket Hall level itself, show the full central concourse hall (not edge-to-edge across the entire pit).
    const centerV = (deepMinV + deepMaxV) * 0.5 - 4.0;
    const halfSpanV = Math.min((v1 - v0) * 0.36, 17.5);
    v0 = Math.max(fp.minV + 5.0, centerV - halfSpanV);
    v1 = Math.min(fp.maxV - 6.0, centerV + halfSpanV);
  }

  return {
    cx: (u0 + u1) / 2,
    cz: (v0 + v1) / 2,
    spanU: Math.max(6, u1 - u0),
    spanV: Math.max(6, v1 - v0),
    minU: fp.minU,
    maxU: fp.maxU,
    minV: fp.minV,
    maxV: fp.maxV,
  };
}

/** World-space bounds of the stepped-back mezzanine slab so circulating riders stay strictly on the concourse. */
export function stationMezzanineBox(station: DecodedUndergroundStation) {
  const tr = stationLocalTransform(station);
  const r = computeMezzanineRect(station, tr, true);
  return { center: tr.toWorld(r.cx, r.cz), spanU: r.spanU, spanV: r.spanV, yaw: station.yaw };
}

/** Draws the mezzanine / ticket hall concourse, under-slab piers, escalators, ticket machines/validators or turnstiles, and info booth. */
export function drawUndergroundMezzanine(
  m: CitySolids,
  station: DecodedUndergroundStation,
  tr: StationLocalTransform,
  baseY: number,
  cutFloorY: number,
  cutOverDeep: boolean,
  visiblePlatforms: readonly DecodedStationPlatform[],
  platformRise: number,
  labels: FloorFixtures["labels"],
): MezzanineRect {
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres) - baseY;
  const ceilingH = Math.max(1.1, metres(station.mezzanineDepthMetres) - 0.28);
  const accent = station.signAccent ?? "#005aa0";
  const r = computeMezzanineRect(station, tr, cutOverDeep);
  const { cx, cz: slabZ, spanU: slabU, spanV: slabV, minU, maxU, minV, maxV } = r;

  // Thick structural concrete slab edge + bright terrazzo concourse paving.
  const slabThick = 0.28;
  const slabBot = mezY - slabThick;
  m.box(cx, slabBot, slabZ, slabU, slabThick - 0.04, slabV, SLAB_SOFFIT);
  // Crisp outer concrete slab edge band so the -4.0 m floor plate reads sharply against the pit.
  for (const side of [-1, 1]) {
    m.box(cx, slabBot - 0.02, slabZ + side * (slabV / 2 - 0.10), slabU + 0.08, slabThick + 0.04, 0.22, SLAB_EDGE);
    m.box(cx + side * (slabU / 2 - 0.10), slabBot - 0.02, slabZ, 0.22, slabThick + 0.04, slabV + 0.08, SLAB_EDGE);
  }
  m.box(cx, mezY - 0.04, slabZ, slabU - 0.18, 0.06, slabV - 0.18, TERRAZZO);
  m.box(cx, mezY + 0.02, slabZ, slabU * 0.84, 0.015, 1.0, TERRAZZO_BAND);
  // Low architectural cutaway perimeter curb defining the Ticket Hall enclosure.
  for (const side of [-1, 1]) {
    m.box(cx, mezY + 0.02, slabZ + side * (slabV / 2 - 0.12), slabU * 0.88, 0.34, 0.14, CONCOURSE_CURB);
  }

  // Structural concrete piers underneath the Ticket Hall slab down to the cut floor so it never floats.
  const underDrop = slabBot - cutFloorY;
  if (underDrop > 0.18) {
    const colU = Math.max(3, Math.min(5, Math.round(slabU / 7)));
    const colV = Math.max(2, Math.min(4, Math.round(slabV / 8)));
    for (let iu = 0; iu < colU; iu++) {
      const px = cx - slabU * 0.42 + (iu / Math.max(1, colU - 1)) * (slabU * 0.84);
      for (let iv = 0; iv < colV; iv++) {
        const pz = slabZ - slabV * 0.38 + (iv / Math.max(1, colV - 1)) * (slabV * 0.76);
        if (hitsPlatformTrack(px, pz, visiblePlatforms, tr)) continue;
        m.box(px, cutFloorY, pz, 0.40, underDrop, 0.40, PIER_CONCRETE);
        m.box(px, slabBot - 0.18, pz, 0.62, 0.18, 0.62, SLAB_EDGE);
      }
    }
  }

  // Steel concourse columns rising above the Ticket Hall floor.
  const cols = Math.max(3, Math.min(5, Math.round(slabU / 6.5)));
  for (let i = 0; i < cols; i++) {
    const px = cx - slabU * 0.38 + (i / Math.max(1, cols - 1)) * (slabU * 0.76);
    m.box(px, mezY + 0.03, slabZ - slabV * 0.32, 0.24, ceilingH * 0.78, 0.24, COLUMN_STEEL);
    m.box(px, mezY + 0.03, slabZ + slabV * 0.32, 0.24, ceilingH * 0.78, 0.24, COLUMN_STEEL);
  }

  // Station information kiosk booth with illuminated header band.
  const boothX = cx - slabU * 0.20, boothZ = slabZ - slabV * 0.08;
  if (!placeFixture(m, "kiosk", [boothX, mezY + .03, boothZ], Math.PI / 2,
    { colors: { accent, iron: INFO_BOOTH, stone: GRANITE, glass: GLASS_RAIL, lampshade: SIGN_TEXT } })) {
    m.box(boothX, mezY + 0.03, boothZ, 3.0, 0.92, 1.55, INFO_BOOTH);
    m.box(boothX, mezY + 0.95, boothZ, 3.1, 0.08, 1.65, GRANITE);
    m.box(boothX, mezY + 1.03, boothZ, 2.7, 0.52, 1.35, GLASS_RAIL);
    m.box(boothX, mezY + 1.55, boothZ, 3.15, 0.24, 1.70, accent);
    m.box(boothX, mezY + 1.60, boothZ + 0.87, 2.1, 0.12, 0.04, illuminated(SIGN_TEXT, true));
  }

  // Ticket machines & validators (proof-of-payment) OR turnstile gate row (gated networks).
  const rowX = cx + slabU * 0.16, rowZ = slabZ - slabV * 0.04;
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
  m.box(cx, mezY + 1.38, slabZ + slabV * 0.22, 4.2, 0.34, 0.16, accent);
  uniqueLines.forEach((p, idx) => {
    const bx = cx - 1.2 + idx * 1.2;
    m.box(bx, mezY + 1.42, slabZ + slabV * 0.31, 0.72, 0.24, 0.05, illuminated(p.colour, true));
  });

  // Staircases descending from mapped street entrances into the -4.0 m Ticket Hall (with access walkways where needed).
  const streetY = GROUND_Y - baseY;
  for (const ent of station.entrances) {
    const [ex, ez] = tr.toLocal(ent.at[0], ent.at[1]);
    if (ex < minU - 3 || ex > maxU + 3 || ez < minV - 3 || ez > maxV + 3) continue;
    const landX = Math.max(cx - slabU * 0.44, Math.min(cx + slabU * 0.44, ex));
    const landZ = Math.max(slabZ - slabV * 0.42, Math.min(slabZ + slabV * 0.42, ez));
    const dx = ex - landX, dz = ez - landZ, distToSlab = Math.hypot(dx, dz);
    if (distToSlab > 16) continue;
    const dirX = distToSlab > 0.5 ? dx / distToSlab : Math.cos(tr.relYaw(ent.yaw));
    const dirZ = distToSlab > 0.5 ? dz / distToSlab : Math.sin(tr.relYaw(ent.yaw));
    const flightRun = Math.min(Math.max(3.4, distToSlab), 5.6);
    const stairFootX = ex - dirX * flightRun, stairFootZ = ez - dirZ * flightRun;
    drawEscalatorFlight(m, ex, ez, streetY, stairFootX, stairFootZ, mezY + 0.04, 1.25, false);
    // Connect the stair landing to the Ticket Hall slab with a supported concrete access corridor if offset.
    const corrLen = Math.hypot(landX - stairFootX, landZ - stairFootZ);
    if (corrLen > 0.6) {
      const cYaw = Math.atan2(landZ - stairFootZ, landX - stairFootX);
      const midX = (stairFootX + landX) / 2, midZ = (stairFootZ + landZ) / 2;
      m.box(midX, mezY - 0.18, midZ, corrLen + 0.5, 0.20, 1.75, SLAB_EDGE, cYaw);
      if (mezY - 0.18 - cutFloorY > 0.3 && !hitsPlatformTrack(midX, midZ, visiblePlatforms, tr)) {
        m.box(midX, cutFloorY, midZ, 0.36, mezY - 0.18 - cutFloorY, 0.36, PIER_CONCRETE, cYaw);
      }
    }
  }

  // Escalator & stair banks descending from the Ticket Hall down to EVERY visible platform level (including U2, U8, U5).
  for (const p of visiblePlatforms) {
    if (p.depthMetres <= station.mezzanineDepthMetres + 0.4) continue;
    const [px, pz] = tr.toLocal(p.center[0], p.center[1]);
    const pYaw = tr.relYaw(p.yaw);
    const pux = Math.cos(pYaw), puz = Math.sin(pYaw);
    const halfLen = metres(p.lengthMetres) * 0.40;
    const pTop = platformRailY(p.depthMetres) + platformRise - baseY;
    const edgeX = Math.max(cx - slabU * 0.44, Math.min(cx + slabU * 0.44, px));
    const edgeZ = Math.max(slabZ - slabV * 0.44, Math.min(slabZ + slabV * 0.44, pz));
    const proj = Math.max(-halfLen, Math.min(halfLen, (edgeX - px) * pux + (edgeZ - pz) * puz));
    const botX = px + pux * proj, botZ = pz + puz * proj;
    const topX = Math.max(cx - slabU * 0.46, Math.min(cx + slabU * 0.46, botX));
    const topZ = Math.max(slabZ - slabV * 0.46, Math.min(slabZ + slabV * 0.46, botZ));
    const edx = botX - topX, edz = botZ - topZ, gap = Math.hypot(edx, edz);
    if (gap > 20) continue;
    const dirX = gap > 0.2 ? edx / gap : 0, dirZ = gap > 0.2 ? edz / gap : 1;
    const desiredRun = Math.max(3.6, Math.min(8.5, (mezY - pTop) * 2.4 + 1.2));
    if (gap > desiredRun + 1.0) {
      // Short supported transfer gallery bridging horizontally from the Ticket Hall edge to the escalator top.
      const bridgeLen = gap - desiredRun;
      const headX = topX + dirX * bridgeLen, headZ = topZ + dirZ * bridgeLen;
      const bYaw = Math.atan2(dirZ, dirX);
      const bnx = -dirZ, bnz = dirX;
      const mx = (topX + headX) / 2, mz = (topZ + headZ) / 2;
      m.box(mx, mezY - 0.20, mz, bridgeLen + 0.5, 0.22, 2.2, SLAB_EDGE, bYaw);
      for (const side of [-1, 1]) {
        m.box(mx + bnx * side * 1.02, mezY + 0.02, mz + bnz * side * 1.02, bridgeLen + 0.4, 0.42, 0.08, GLASS_RAIL, bYaw);
        m.box(mx + bnx * side * 1.02, mezY + 0.44, mz + bnz * side * 1.02, bridgeLen + 0.4, 0.06, 0.10, COLUMN_STEEL, bYaw);
      }
      if (mezY - 0.20 - cutFloorY > 0.3 && !hitsPlatformTrack(headX, headZ, visiblePlatforms, tr)) {
        m.box(headX, cutFloorY, headZ, 0.38, mezY - 0.20 - cutFloorY, 0.38, PIER_CONCRETE, bYaw);
      }
      drawEscalatorFlight(m, headX, headZ, mezY + 0.02, botX, botZ, pTop, 1.45, true);
    } else {
      const run = Math.max(3.2, gap || desiredRun);
      const startX = botX - dirX * run, startZ = botZ - dirZ * run;
      drawEscalatorFlight(m, startX, startZ, mezY + 0.02, botX, botZ, pTop, 1.45, true);
    }
  }

  // On the Ticket Hall level alone, draw marked descending stairhead bays showing where passengers go down to each line.
  if (!visiblePlatforms.length && uniqueLines.length) {
    uniqueLines.forEach((p, idx) => {
      const bx = cx - (uniqueLines.length - 1) * 3.8 + idx * 7.6;
      const bz = slabZ + slabV * 0.30;
      m.box(bx, mezY - 0.14, bz, 3.0, 0.16, 2.8, "#3e444c");
      for (let s = 0; s < 5; s++) {
        m.box(bx, mezY - 0.02 - s * 0.05, bz - 0.9 + s * 0.45, 2.6, 0.06, 0.38, s % 2 ? "#9aa0a6" : "#6c737a");
      }
      for (const side of [-1, 1]) {
        m.box(bx + side * 1.48, mezY + 0.04, bz, 0.08, 0.44, 2.8, GLASS_RAIL);
      }
      m.box(bx, mezY + 0.04, bz - 1.40, 3.0, 0.44, 0.08, GLASS_RAIL);
      m.box(bx, mezY + 1.20, bz, 2.6, 0.32, 0.16, illuminated(p.colour, true));
    });
  }

  labels.push({ name: `Ticket Hall (-${station.mezzanineDepthMetres.toFixed(1)} m)`, at: [boothX, mezY + 2.0, boothZ] });
  return r;
}

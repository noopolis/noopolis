// Pure layout fixtures for every level of a baked underground rapid-transit station:
// - Platform halls at exact real position, yaw, length, width and depth (small & large profiles)
// - Raised concrete platforms with tactile edge strips, tiled walls, structural columns, benches,
//   bins, illuminated station nameboards & line badges, and stairs/escalators
// - Real trackbeds aligned with stationLineTracks() (sleepers, 1,435 mm standard-gauge rails,
//   third rail, concrete tunnel portals with red/green signals)
// - Mezzanine / ticket hall with terrazzo paving, escalators/stairs from street entrances and to
//   platforms, ticket machines & validators (or turnstile gate banks), info kiosk and ceiling lights.
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { FloorFixtures } from "../../../shared/layout/place-frame.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationPlatform, DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY, stationLineTracks } from "./city-transit-underground-track.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const HALF_GAUGE = 1.435 / 2 / CITY_UNIT;
// Real metro platform floor sits ~0.96 m above rail head.
export const UNDERGROUND_PLATFORM_RISE = metres(0.96);

const GRANITE = "#d6d2c8";
const GRANITE_SIDE = "#939088";
const TERRAZZO = "#ccc8be";
const TERRAZZO_BAND = "#b8b3a8";
const SLAB_EDGE = "#585c62";
const TRACK_BED = "#2e2d2b";
const SLEEPER = "#66625c";
const RAIL_STEEL = "#c4c9cd";
const THIRD_RAIL = "#d9b134";
const PORTAL_CONCRETE = "#696d72";
const PORTAL_VOID = "#14161a";
const COLUMN_STEEL = "#49545c";
const SAFETY_WHITE = "#eceae0";
const SAFETY_YELLOW = "#e2bd3a";
const ESCALATOR_BODY = "#5c646b";
const ESCALATOR_STEP = "#8b9299";
const GLASS_RAIL = "#7da0b2";
const TICKET_YELLOW = "#e6bc24";
const TICKET_DARK = "#2c3138";
const VALIDATOR_RED = "#c44536";
const GATE_BODY = "#737b82";
const GATE_LIGHT = "#4ad470";
const INFO_BOOTH = "#294c70";
const BENCH_WOOD = "#a67e56";
const LIGHT_STRIP = "#f4eedc";
const SIGN_TEXT = "#f2f6fa";

interface LocalTransform {
  readonly cos: number;
  readonly sin: number;
  readonly cx: number;
  readonly cz: number;
  readonly yaw: number;
  toLocal(x: number, z: number): [number, number];
  relYaw(worldYaw: number): number;
}

function localTransform(station: DecodedUndergroundStation): LocalTransform {
  const [cx, cz] = station.center;
  const cos = Math.cos(station.yaw), sin = Math.sin(station.yaw);
  return {
    cos, sin, cx, cz, yaw: station.yaw,
    toLocal(x: number, z: number): [number, number] {
      const dx = x - cx, dz = z - cz;
      return [cos * dx + sin * dz, -sin * dx + cos * dz];
    },
    relYaw: (worldYaw: number): number => worldYaw - station.yaw,
  };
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
  // Side balustrades following the slope.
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

/** Draws a real trackbed (ballast/concrete trough, sleepers, standard-gauge rails, third rail, tunnel portals). */
function drawTrackSegment(
  m: CitySolids,
  aLocal: Point2,
  bLocal: Point2,
  railY: number,
  baseY: number,
  thirdRailSide: 1 | -1,
  carWidthMetres: number,
): void {
  const dx = bLocal[0] - aLocal[0], dz = bLocal[1] - aLocal[1], len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const yaw = Math.atan2(dz, dx);
  const mx = (aLocal[0] + bLocal[0]) / 2, mz = (aLocal[1] + bLocal[1]) / 2;
  const nx = -dz / len, nz = dx / len;
  const y = railY - baseY;
  const bedW = Math.max(1.25, metres(carWidthMetres) + 0.35);

  // Dark concrete track trough below the rails.
  m.box(mx, y - 0.14, mz, len, 0.08, bedW, TRACK_BED, yaw);
  // Concrete sleepers every ~0.85 m along the track.
  const sleeperStep = metres(0.85);
  const sleeperCount = Math.min(80, Math.max(6, Math.floor(len / sleeperStep)));
  for (let i = 0; i < sleeperCount; i++) {
    const t = (i + 0.5) / sleeperCount;
    m.box(aLocal[0] + dx * t, y - 0.07, aLocal[1] + dz * t, 0.10, 0.05, HALF_GAUGE * 2.5, SLEEPER, yaw);
  }
  // Two raised 1,435 mm standard-gauge steel running rails.
  for (const side of [-1, 1]) {
    m.box(mx + nx * side * HALF_GAUGE, y - 0.02, mz + nz * side * HALF_GAUGE, len, 0.05, 0.045, RAIL_STEEL, yaw);
  }
  // Yellow insulated third-rail conductor cover beside the outer rail.
  const thirdOff = thirdRailSide * (HALF_GAUGE + 0.16);
  m.box(mx + nx * thirdOff, y, mz + nz * thirdOff, len - 0.6, 0.09, 0.07, THIRD_RAIL, yaw);

  // Concrete box/arch tunnel portals with glowing red/green block signals at both ends.
  const portalH = metres(4.0);
  const portalW = bedW + 0.65;
  for (const end of [0, 1] as const) {
    const px = end === 0 ? aLocal[0] : bLocal[0];
    const pz = end === 0 ? aLocal[1] : bLocal[1];
    const inDir = end === 0 ? 1 : -1;
    // Left and right portal piers + lintel headwall.
    for (const side of [-1, 1]) {
      m.box(px + nx * side * (portalW * 0.44), y - 0.08, pz + nz * side * (portalW * 0.44), 0.72, portalH, 0.44, PORTAL_CONCRETE, yaw);
    }
    m.box(px, y + portalH - 0.52, pz, 0.78, 0.52, portalW + 0.2, PORTAL_CONCRETE, yaw);
    // Dark tunnel bore backing behind the portal opening.
    const backX = px - (dx / len) * inDir * 0.34;
    const backZ = pz - (dz / len) * inDir * 0.34;
    m.box(backX, y - 0.06, backZ, 0.12, portalH - 0.46, portalW - 0.6, PORTAL_VOID, yaw);
    // Block signal light on the portal pier facing into the platform.
    const sigX = px + (dx / len) * inDir * 0.40 + nx * (portalW * 0.44);
    const sigZ = pz + (dz / len) * inDir * 0.40 + nz * (portalW * 0.44);
    m.box(sigX, y + 0.92, sigZ, 0.10, 0.28, 0.12, TICKET_DARK, yaw);
    m.box(sigX + (dx / len) * inDir * 0.06, y + 1.06, sigZ + (dz / len) * inDir * 0.06, 0.06, 0.08, 0.08,
      illuminated(end === 0 ? "#4ad470" : "#e04838", true), yaw);
  }
}

/** Draws one real-dimensioned underground platform hall (slab, safety edges, columns, signs, benches, tiled walls). */
function drawPlatformHall(
  m: CitySolids,
  station: DecodedUndergroundStation,
  plat: DecodedStationPlatform,
  tr: LocalTransform,
  baseY: number,
  labels: FloorFixtures["labels"],
  withLabel: boolean,
): void {
  const [lx, lz] = tr.toLocal(plat.center[0], plat.center[1]);
  const yaw = tr.relYaw(plat.yaw);
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  const nx = -uz, nz = ux;
  const len = metres(plat.lengthMetres);
  const wid = metres(plat.widthMetres);
  const railY = platformRailY(plat.depthMetres);
  const platTop = railY + UNDERGROUND_PLATFORM_RISE - baseY;
  const platBot = railY - 0.14 - baseY;
  const hallH = metres(3.3);
  const accent = station.signAccent ?? "#005aa0";
  const tile = plat.tileColour ?? "#6c8c86";

  // Raised concrete/granite platform body and light top paving.
  m.box(lx, platBot, lz, len, platTop - platBot - 0.04, wid, GRANITE_SIDE, yaw);
  m.box(lx, platTop - 0.04, lz, len + 0.04, 0.05, wid + 0.04, GRANITE, yaw);

  // Crisp white platform edge and yellow tactile safety guide strips along both boarding edges.
  for (const side of [-1, 1]) {
    const edgeOff = side * (wid / 2 - 0.09);
    m.box(lx + nx * edgeOff, platTop + 0.01, lz + nz * edgeOff, len - 0.1, 0.02, 0.11, SAFETY_WHITE, yaw);
    const tacOff = side * (wid / 2 - 0.34);
    m.box(lx + nx * tacOff, platTop + 0.01, lz + nz * tacOff, len - 0.2, 0.02, 0.09, SAFETY_YELLOW, yaw);
  }

  // Central spine of steel structural columns, backlit station nameboards, benches and ceiling light beams.
  const colCount = Math.max(4, Math.floor(len / metres(13)));
  for (let i = 0; i < colCount; i++) {
    const along = -len * 0.42 + (i / Math.max(1, colCount - 1)) * (len * 0.84);
    const cx = lx + ux * along, cz = lz + uz * along;
    m.box(cx, platTop, cz, 0.22, hallH, 0.22, COLUMN_STEEL, yaw);
    // Illuminated overhead line-colour fascia & station sign hanging between alternating columns.
    if (i % 2 === 0) {
      m.box(cx, platTop + hallH - 0.56, cz, 2.2, 0.32, 0.16, accent, yaw);
      m.box(cx, platTop + hallH - 0.52, cz, 1.55, 0.14, 0.19, illuminated(SIGN_TEXT, true), yaw);
      m.box(cx + ux * 1.15, platTop + hallH - 0.56, cz + uz * 1.15, 0.42, 0.32, 0.18, illuminated(plat.colour, true), yaw);
    }
    // Benches & bins between columns.
    if (i + 1 < colCount && i % 2 === 1) {
      const midAlong = along + (len * 0.42) / Math.max(1, colCount - 1);
      const bx = lx + ux * midAlong, bz = lz + uz * midAlong;
      m.box(bx, platTop, bz, 1.35, 0.24, 0.38, BENCH_WOOD, yaw);
      m.box(bx + ux * 1.1, platTop, bz + uz * 1.1, 0.22, 0.38, 0.22, TICKET_DARK, yaw);
    }
  }

  // Continuous overhead illuminated ceiling strip lights along the platform canopy spine.
  m.box(lx, platTop + hallH - 0.08, lz, len * 0.90, 0.07, 0.28, illuminated(LIGHT_STRIP), yaw);

  // Tiled back wall along the outer side of the trackbed so the hall reads in Grenander/metro tile colour.
  const wallDist = metres(plat.trackOffsetMetres + plat.carWidthMetres * 0.72);
  const wx = lx - nx * wallDist, wz = lz - nz * wallDist;
  m.box(wx, platBot, wz, len + 2.0, hallH + 0.5, 0.18, tile, yaw);
  m.box(wx + nx * 0.12, platTop + 0.95, wz + nz * 0.12, len * 0.85, 0.16, 0.05, plat.colour, yaw);

  if (withLabel) {
    const profileTag = plat.profile === "small" ? "Kleinprofil" : "Großprofil";
    labels.push({ name: `${plat.lineRef} · ${profileTag} (-${plat.depthMetres.toFixed(1)} m)`, at: [lx, platTop + 1.9, lz] });
  }
}

/** Draws the mezzanine / ticket hall concourse, escalators, ticket machines/validators or turnstiles, and info booth. */
function drawMezzanine(
  m: CitySolids,
  station: DecodedUndergroundStation,
  tr: LocalTransform,
  baseY: number,
  cutOverDeep: boolean,
  labels: FloorFixtures["labels"],
): void {
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres) - baseY;
  const ceilingH = metres(station.mezzanineDepthMetres) - 0.22;
  const accent = station.signAccent ?? "#005aa0";
  // Measure local excavation span.
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of station.footprint) {
    const [u, v] = tr.toLocal(x, z);
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (v < minV) minV = v; if (v > maxV) maxV = v;
  }
  const spanU = maxU - minU - 1.2, spanV = maxV - minV - 1.2;
  const cx = (minU + maxU) / 2, cz = (minV + maxV) / 2;

  // On deep platform cutaways, recess the mezzanine slab to the back-half gallery so platforms & trains
  // below stay completely unobstructed while still showing the full ticket hall, stairs and escalators above!
  const slabV = cutOverDeep ? spanV * 0.34 : spanV * 0.72;
  const slabZ = cutOverDeep ? minV + 1.0 + slabV / 2 : cz;
  const slabU = cutOverDeep ? spanU * 0.78 : spanU * 0.84;

  // Structural concrete slab cross-section + bright terrazzo concourse paving.
  m.box(cx, mezY - 0.18, slabZ, slabU, 0.16, slabV, SLAB_EDGE);
  m.box(cx, mezY - 0.02, slabZ, slabU - 0.12, 0.05, slabV - 0.12, TERRAZZO);
  m.box(cx, mezY + 0.03, slabZ, slabU * 0.88, 0.015, 0.85, TERRAZZO_BAND);

  // Structural columns & illuminated overhead concourse lighting strips.
  const cols = 5;
  for (let i = 0; i < cols; i++) {
    const px = cx - slabU * 0.38 + (i / (cols - 1)) * (slabU * 0.76);
    m.box(px, mezY + 0.03, slabZ - slabV * 0.34, 0.24, ceilingH, 0.24, COLUMN_STEEL);
    m.box(px, mezY + 0.03, slabZ + slabV * 0.34, 0.24, ceilingH, 0.24, COLUMN_STEEL);
  }
  m.box(cx, mezY + ceilingH - 0.08, slabZ, slabU * 0.78, 0.06, 0.28, illuminated(LIGHT_STRIP));

  // Station information kiosk booth with illuminated header band.
  const boothX = cx - slabU * 0.14, boothZ = slabZ - slabV * 0.12;
  m.box(boothX, mezY + 0.03, boothZ, 2.8, 0.92, 1.45, INFO_BOOTH);
  m.box(boothX, mezY + 0.95, boothZ, 2.9, 0.08, 1.55, GRANITE);
  m.box(boothX, mezY + 1.03, boothZ, 2.5, 0.52, 1.25, GLASS_RAIL);
  m.box(boothX, mezY + 1.55, boothZ, 2.95, 0.24, 1.60, accent);
  m.box(boothX, mezY + 1.60, boothZ + 0.82, 2.0, 0.12, 0.04, illuminated(SIGN_TEXT, true));

  // Ticket machines & validators (proof-of-payment) OR turnstile gate row (gated networks).
  const rowX = cx + slabU * 0.12, rowZ = slabZ - slabV * 0.08;
  if (station.hasTurnstiles) {
    for (let i = -3; i <= 3; i++) {
      m.box(rowX + i * 0.68, mezY + 0.03, rowZ, 0.20, 0.56, 0.72, GATE_BODY);
      m.box(rowX + i * 0.68, mezY + 0.59, rowZ + 0.34, 0.14, 0.06, 0.06, illuminated(GATE_LIGHT, true));
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const mx = rowX + (i - 1.5) * 0.86;
      m.box(mx, mezY + 0.03, rowZ - 0.45, 0.46, 0.96, 0.34, TICKET_YELLOW);
      m.box(mx, mezY + 0.56, rowZ - 0.27, 0.32, 0.24, 0.03, illuminated("#dcecf8"));
      m.box(mx, mezY + 0.03, rowZ + 0.55, 0.14, 0.58, 0.14, VALIDATOR_RED);
      m.box(mx, mezY + 0.61, rowZ + 0.55, 0.18, 0.16, 0.18, TICKET_YELLOW);
    }
  }

  // Line-colour wayfinding gantry hanging over the mezzanine stairhead.
  const uniqueLines = [...new Map(station.platforms.map((p) => [p.lineId, p])).values()];
  m.box(cx, mezY + 1.38, slabZ + slabV * 0.28, 3.8, 0.32, 0.14, accent);
  uniqueLines.forEach((p, idx) => {
    const bx = cx - 1.1 + idx * 1.1;
    m.box(bx, mezY + 1.42, slabZ + slabV * 0.36, 0.62, 0.22, 0.05, illuminated(p.colour, true));
  });

  // Escalators & stairs descending from street entrances into the mezzanine.
  const streetY = GROUND_Y - baseY;
  for (const ent of station.entrances) {
    const [ex, ez] = tr.toLocal(ent.at[0], ent.at[1]);
    if (ex < minU - 2 || ex > maxU + 2 || ez < minV - 2 || ez > maxV + 2) continue;
    const landX = Math.max(cx - slabU * 0.42, Math.min(cx + slabU * 0.42, ex));
    const landZ = Math.max(slabZ - slabV * 0.36, Math.min(slabZ + slabV * 0.36, ez));
    const run = Math.hypot(landX - ex, landZ - ez);
    const sx = run > 1.2 ? ex : landX + Math.cos(tr.relYaw(ent.yaw)) * 3.2;
    const sz = run > 1.2 ? ez : landZ + Math.sin(tr.relYaw(ent.yaw)) * 3.2;
    drawEscalatorFlight(m, sx, sz, streetY, landX, landZ, mezY + 0.04, 1.1, false);
  }

  // Escalator banks descending from the mezzanine edge down to each platform below!
  for (const p of station.platforms) {
    if (p.depthMetres <= station.mezzanineDepthMetres + 1.8) continue;
    const [px, pz] = tr.toLocal(p.center[0], p.center[1]);
    const pTop = platformRailY(p.depthMetres) + UNDERGROUND_PLATFORM_RISE - baseY;
    const topX = Math.max(cx - slabU * 0.40, Math.min(cx + slabU * 0.40, px));
    const topZ = slabZ + slabV * 0.42;
    const botX = px, botZ = Math.max(topZ + 2.6, Math.min(pz, topZ + 8.5));
    drawEscalatorFlight(m, topX, topZ, mezY + 0.02, botX, botZ, pTop, 1.35, true);
  }

  labels.push({ name: `Ticket Hall (-${station.mezzanineDepthMetres.toFixed(1)} m)`, at: [boothX, mezY + 2.0, boothZ] });
}

/** Builds `FloorFixtures[]` for every cutaway level of a baked underground station (bottom-up). */
export function buildUndergroundFixtures(
  station: DecodedUndergroundStation,
  linePointsById: ReadonlyMap<string, readonly Point2[]>,
): FloorFixtures[] {
  const tr = localTransform(station);
  const drawnLines = new Set(station.platforms.map((p) => p.lineId));
  const tracksByLine = new Map(
    [...drawnLines].map((lineId) => [lineId, stationLineTracks(station, lineId, linePointsById.get(lineId))]),
  );

  return station.levels.map((level) => {
    const m = citySolids();
    const labels: FloorFixtures["labels"] = [];
    const baseY = GROUND_Y - metres(level.depthMetres);
    const maxVisibleDepth = level.depthMetres + 1.8;

    // Draw all platforms at or shallower than this cutaway level so deeper cuts reveal the stacked multi-level section.
    const drawnTrackLines = new Set<string>();
    for (const plat of station.platforms) {
      if (plat.depthMetres > maxVisibleDepth) continue;
      const isPrimary = level.platformIds.includes(plat.id);
      drawPlatformHall(m, station, plat, tr, baseY, labels, isPrimary);
      if (!drawnTrackLines.has(plat.lineId)) {
        drawnTrackLines.add(plat.lineId);
        const info = tracksByLine.get(plat.lineId);
        if (info) {
          for (const seg of info.drawnTracks) {
            drawTrackSegment(
              m,
              tr.toLocal(seg.a[0], seg.a[1]),
              tr.toLocal(seg.b[0], seg.b[1]),
              seg.railY,
              baseY,
              seg.thirdRailSide,
              plat.carWidthMetres,
            );
          }
        }
      }
    }

    // Mezzanine / ticket hall sits above the platforms: full on the mezzanine level, stepped back on deeper platform levels.
    drawMezzanine(m, station, tr, baseY, level.kind !== "mezzanine", labels);

    return { faces: m.faces, labels };
  });
}

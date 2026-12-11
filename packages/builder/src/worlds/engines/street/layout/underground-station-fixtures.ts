// Pure layout fixtures for every level of a baked underground rapid-transit station:
// - Platform halls at exact real position, yaw, length, width and depth (small & large profiles)
// - Structural concrete decks, under-deck piers, glazed lift shafts and inter-platform transfers
// - Raised concrete platforms with tactile edge strips, tiled walls, structural columns, benches,
//   bins, illuminated station nameboards & line badges
// - Real trackbeds aligned with stationLineTracks() (sleepers, 1,435 mm standard-gauge rails,
//   third rail, concrete tunnel portals with red/green signals)
// - Mezzanine / ticket hall delegated to underground-station-mezzanine.ts.
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, fitFixture, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import type { FloorFixtures } from "../../../shared/layout/index.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationPlatform, DecodedUndergroundStation } from "./city-transit-format.ts";
import { platformRailY, stationLineTracks } from "./city-transit-underground-track.ts";
import type { Point2 } from "./street-path-types.ts";
import {
  drawUndergroundMezzanine,
  footprintLocalBounds,
  stationLocalTransform,
  type StationLocalTransform,
} from "./underground-station-mezzanine.ts";
import {
  drawMappedLiftShafts,
  drawPlatformSubstructure,
  drawPlatformTransfers,
} from "./underground-station-structure.ts";

export { stationMezzanineBox } from "./underground-station-mezzanine.ts";

const metres = (m: number): number => m / CITY_UNIT;
const HALF_GAUGE = 1.435 / 2 / CITY_UNIT;
// Real metro platform floor sits ~0.96 m above rail head.
export const UNDERGROUND_PLATFORM_RISE = metres(0.96);

const GRANITE = "#dad6cc";
const GRANITE_SIDE = "#a6a29a";
const PIT_EARTH = "#94816c";
const FOUNDATION_MAT = "#b5afa4";
const TRACK_BED = "#464542";
const SLEEPER = "#807c76";
const RAIL_STEEL = "#d4d9dd";
const THIRD_RAIL = "#e2bc40";
const PORTAL_CONCRETE = "#8e939a";
const PORTAL_VOID = "#282c32";
const COLUMN_STEEL = "#4e5a63";
const SAFETY_WHITE = "#f0eee4";
const SAFETY_YELLOW = "#e6c03c";
const TICKET_DARK = "#363c44";
const BENCH_WOOD = "#b58b60";
const SIGN_TEXT = "#f2f6fa";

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
    for (const side of [-1, 1]) {
      m.box(px + nx * side * (portalW * 0.44), y - 0.08, pz + nz * side * (portalW * 0.44), 0.72, portalH, 0.44, PORTAL_CONCRETE, yaw);
    }
    m.box(px, y + portalH - 0.52, pz, 0.78, 0.52, portalW + 0.2, PORTAL_CONCRETE, yaw);
    const backX = px - (dx / len) * inDir * 0.34;
    const backZ = pz - (dz / len) * inDir * 0.34;
    m.box(backX, y - 0.06, backZ, 0.12, portalH - 0.46, portalW - 0.6, PORTAL_VOID, yaw);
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
  tr: StationLocalTransform,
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

  // Central spine of steel structural columns, backlit station nameboards, benches and bins.
  const colCount = Math.max(4, Math.floor(len / metres(13)));
  for (let i = 0; i < colCount; i++) {
    const along = -len * 0.42 + (i / Math.max(1, colCount - 1)) * (len * 0.84);
    const cx = lx + ux * along, cz = lz + uz * along;
    m.box(cx, platTop, cz, 0.22, hallH, 0.22, COLUMN_STEEL, yaw);
    if (i % 2 === 0) {
      m.box(cx, platTop + hallH - 0.56, cz, 2.2, 0.32, 0.16, accent, yaw);
      m.box(cx, platTop + hallH - 0.52, cz, 1.55, 0.14, 0.19, illuminated(SIGN_TEXT, true), yaw);
      m.box(cx + ux * 1.15, platTop + hallH - 0.56, cz + uz * 1.15, 0.42, 0.32, 0.18, illuminated(plat.colour, true), yaw);
    }
    if (i + 1 < colCount && i % 2 === 1) {
      const midAlong = along + (len * 0.42) / Math.max(1, colCount - 1);
      const bx = lx + ux * midAlong, bz = lz + uz * midAlong;
      if (!fitFixture(m, "berlin-bench", bx, platTop, bz, 1.35, .445, .38, yaw + Math.PI / 2, { wood: BENCH_WOOD }))
        m.box(bx, platTop, bz, 1.35, 0.24, 0.38, BENCH_WOOD, yaw);
      if (!fitFixture(m, "berlin-bin", bx + ux * 1.1, platTop, bz + uz * 1.1, .22, .38, .22, yaw + Math.PI / 2, { iron: TICKET_DARK }))
        m.box(bx + ux * 1.1, platTop, bz + uz * 1.1, 0.22, 0.38, 0.22, TICKET_DARK, yaw);
    }
  }

  // Tiled back wall along the outer side of the trackbed (away from any sibling platform of the same line).
  const sibling = station.platforms.find((other) => other.id !== plat.id && other.lineId === plat.lineId);
  let wallSide = -1;
  if (sibling) {
    const [sx, sz] = tr.toLocal(sibling.center[0], sibling.center[1]);
    if ((sx - lx) * nx + (sz - lz) * nz < 0) wallSide = 1;
  }
  const wallDist = metres(plat.trackOffsetMetres + plat.carWidthMetres * 0.72);
  const wx = lx + nx * wallSide * wallDist, wz = lz + nz * wallSide * wallDist;
  m.box(wx, platBot, wz, len + 2.0, hallH + 0.35, 0.20, tile, yaw);
  m.box(wx - nx * wallSide * 0.12, platTop + 0.95, wz - nz * wallSide * 0.12, len * 0.85, 0.16, 0.05, plat.colour, yaw);

  if (withLabel) {
    labels.push({ name: `${plat.lineRef} (-${plat.depthMetres.toFixed(1)} m)`, at: [lx, platTop + 1.85, lz] });
  }
}

/** Builds `FloorFixtures[]` for every cutaway level of a baked underground station (bottom-up). */
export function buildUndergroundFixtures(
  station: DecodedUndergroundStation,
  linePointsById: ReadonlyMap<string, readonly Point2[]>,
): FloorFixtures[] {
  const tr = stationLocalTransform(station);
  const drawnLines = new Set(station.platforms.map((p) => p.lineId));
  const tracksByLine = new Map(
    [...drawnLines].map((lineId) => [lineId, stationLineTracks(station, lineId, linePointsById.get(lineId))]),
  );

  const fp = footprintLocalBounds(station, tr);
  return station.levels.map((level) => {
    const m = citySolids();
    const labels: FloorFixtures["labels"] = [];
    const baseY = GROUND_Y - metres(level.depthMetres);
    const maxVisibleDepth = level.depthMetres + 0.8;

    // Visible platforms at or shallower than this cutaway level (empty on a pure mezzanine level).
    const visiblePlatforms = station.platforms.filter((p) => p.depthMetres <= maxVisibleDepth);
    let deepestRailY = baseY;
    for (const plat of visiblePlatforms) {
      deepestRailY = Math.min(deepestRailY, platformRailY(plat.depthMetres));
    }
    const cutFloorY = deepestRailY - 0.36 - baseY;

    // Lit compacted-earth cut floor at this level's depth so stepping through levels reveals deeper layers cleanly.
    m.box(
      (fp.minU + fp.maxU) / 2,
      cutFloorY - 0.16,
      (fp.minV + fp.maxV) / 2,
      fp.maxU - fp.minU - 0.4,
      0.16,
      fp.maxV - fp.minV - 0.4,
      PIT_EARTH,
    );

    const drawnTrackLines = new Set<string>();
    const labeledLines = new Set<string>();
    for (const plat of visiblePlatforms) {
      const deeperPlatforms = visiblePlatforms.filter((other) => other.depthMetres > plat.depthMetres + 1.5);
      drawPlatformSubstructure(m, plat, tr, baseY, cutFloorY, deeperPlatforms);
      const isDeepestHall = Math.abs(platformRailY(plat.depthMetres) - deepestRailY) < 0.2;
      if (isDeepestHall) {
        const [lx, lz] = tr.toLocal(plat.center[0], plat.center[1]);
        const yaw = tr.relYaw(plat.yaw);
        const hallW = metres(plat.trackOffsetMetres + plat.carWidthMetres * 0.72) * 2;
        m.box(lx, cutFloorY - 0.02, lz, metres(plat.lengthMetres) + 2.0, 0.06, hallW + 0.6, FOUNDATION_MAT, yaw);
      }

      const showLabel = !labeledLines.has(plat.lineId);
      if (showLabel) labeledLines.add(plat.lineId);
      drawPlatformHall(m, station, plat, tr, baseY, labels, showLabel);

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

    // Direct inter-platform transfer escalators, stairs and bridges between stacked platform levels.
    drawPlatformTransfers(m, visiblePlatforms, tr, baseY, cutFloorY, UNDERGROUND_PLATFORM_RISE);

    // Mezzanine / ticket hall sits at its real -4.0 m depth with its real central footprint and under-slab columns.
    const mezRect = drawUndergroundMezzanine(
      m,
      station,
      tr,
      baseY,
      cutFloorY,
      level.kind !== "mezzanine",
      visiblePlatforms,
      UNDERGROUND_PLATFORM_RISE,
      labels,
    );

    // Glazed vertical lift shafts at mapped wheelchair-accessible entrances connecting street -> Ticket Hall -> platforms.
    drawMappedLiftShafts(
      m,
      station,
      tr,
      baseY,
      cutFloorY,
      [mezRect.cx, mezRect.cz],
      [mezRect.spanU, mezRect.spanV],
      visiblePlatforms,
      UNDERGROUND_PLATFORM_RISE,
    );

    return { faces: m.faces, labels };
  });
}

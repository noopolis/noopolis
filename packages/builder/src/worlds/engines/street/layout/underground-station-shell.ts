// Pure layout solids for an underground station's earth cross-section shell, subsurface utilities,
// ventilation plant chamber and street-level entrance stairwells.
// Tagged with the station id so city-cutaway.ts peels the camera-facing earth walls away while keeping
// the back/side earth section, utility conduits and concrete slabs visible around the open station.
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationEntrance, DecodedUndergroundStation } from "./city-transit-format.ts";

// Earth cross-section strata and concrete palette in the Noopolis architectural look.
const SOIL_TOP = "#7a6650";
const SOIL_MID = "#6b5440";
const SOIL_DEEP = "#564538";
const SOIL_BASE = "#3f3630";
const SLAB_CONCRETE = "#9da1a6";
const SLAB_DARK = "#70757c";
const PIPE_IRON = "#6b747d";
const PIPE_CONDUIT = "#c8823c";
const PIPE_WATER = "#4886b0";
const PIPE_VALVE = "#c84638";
const VENT_RECESS = "#5d4c3b";
const VENT_RING = "#484f56";
const VENT_BLADE = "#8a939c";
const RAIL_SAFETY = "#ddb640";
const STAIR_STEP = "#868b91";
const STAIR_WELL = "#2c3138";
const RAILING = "#3c434a";
const SIGN_FACE = "#eef4fa";

const metres = (m: number): number => m / CITY_UNIT;

/** Local-to-world helper aligned with the station's excavation yaw. */
function stationTransform(station: DecodedUndergroundStation) {
  const [cx, cz] = station.center;
  const cos = Math.cos(station.yaw), sin = Math.sin(station.yaw);
  const toWorld = (u: number, v: number): [number, number] => [cx + cos * u - sin * v, cz + sin * u + cos * v];
  const fromWorld = (x: number, z: number): [number, number] => {
    const dx = x - cx, dz = z - cz;
    return [cos * dx + sin * dz, -sin * dx + cos * dz];
  };
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, z] of station.footprint) {
    const [u, v] = fromWorld(x, z);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return { cx, cz, cos, sin, minU, maxU, minV, maxV, spanU: maxU - minU, spanV: maxV - minV, toWorld, fromWorld };
}

/** Draws a street-level metro entrance stairwell at its exact mapped OSM coordinate. */
function drawStreetEntrance(
  m: CitySolids,
  ent: DecodedStationEntrance,
  accent: string,
): void {
  const [x, z] = ent.at;
  const yaw = ent.yaw;
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  const vx = -uz, vz = ux;
  const pt = (u: number, v: number): [number, number] => [x + ux * u + vx * v, z + uz * u + vz * v];
  const len = 2.8, wid = 1.45;
  // Granite street surround and recessed stairwell mouth with descending steps.
  m.box(x, GROUND_Y, z, len + 0.36, 0.08, wid + 0.36, "#aba69b", yaw);
  m.box(x, GROUND_Y + 0.02, z, len, 0.06, wid, STAIR_WELL, yaw);
  for (let i = 0; i < 6; i++) {
    const u = -len * 0.38 + i * (len * 0.14);
    const [sx, sz] = pt(u, 0);
    m.box(sx, GROUND_Y + 0.03 - i * 0.04, sz, 0.28, 0.06, wid - 0.16, i % 2 ? STAIR_STEP : "#5c6066", yaw);
  }
  // Perimeter dark steel railings along three sides (back + left + right; front open to street).
  const [bx, bz] = pt(len / 2 + 0.08, 0);
  m.box(bx, GROUND_Y + 0.08, bz, 0.08, 0.48, wid + 0.18, RAILING, yaw);
  for (const side of [-1, 1]) {
    const [sx, sz] = pt(0, side * (wid / 2 + 0.08));
    m.box(sx, GROUND_Y + 0.08, sz, len + 0.16, 0.48, 0.08, RAILING, yaw);
  }
  // Iconic illuminated sign gantry at the stairwell threshold.
  for (const side of [-1, 1]) {
    const [px, pz] = pt(-len * 0.36, side * (wid / 2 + 0.08));
    m.box(px, GROUND_Y + 0.08, pz, 0.09, 1.52, 0.09, RAILING, yaw);
  }
  const [gx, gz] = pt(-len * 0.36, 0);
  m.box(gx, GROUND_Y + 1.36, gz, 0.14, 0.34, wid + 0.28, accent, yaw);
  m.box(gx, GROUND_Y + 1.44, gz, 0.16, 0.18, wid * 0.56, illuminated(SIGN_FACE, true), yaw);
  // Step-free lift glass kiosk next to wheelchair-accessible entrances.
  if (ent.wheelchair) {
    const [lx, lz] = pt(0.2, wid / 2 + 0.92);
    m.box(lx, GROUND_Y + 0.04, lz, 1.05, 1.42, 1.05, "#7c99a8", yaw);
    m.box(lx, GROUND_Y + 1.46, lz, 1.12, 0.10, 1.12, RAILING, yaw);
    m.box(lx, GROUND_Y + 1.18, lz, 1.08, 0.14, 1.08, accent, yaw);
  }
}

/** Draws recessed utility conduits and a ventilation plant chamber inside an earth retaining wall. */
function drawEarthUtilities(
  m: CitySolids,
  wallCenter: [number, number],
  wallYaw: number,
  wallLen: number,
  inwardX: number,
  inwardZ: number,
  floorY: number,
  mezY: number,
): void {
  const [wx, wz] = wallCenter;
  const ux = Math.cos(wallYaw), uz = Math.sin(wallYaw);
  const at = (along: number, inset: number): [number, number] => [wx + ux * along + inwardX * inset, wz + uz * along + inwardZ * inset];

  // Utility pipe ducts running horizontally just below the street slab (water mains, power conduits & sewer pipes).
  const pipeY = GROUND_Y - metres(1.3);
  const [px0, pz0] = at(-wallLen * 0.22, 0.26);
  m.box(px0, pipeY - 0.14, pz0, wallLen * 0.34, 0.28, 0.28, PIPE_WATER, wallYaw);
  m.box(px0, pipeY - 0.52, pz0, wallLen * 0.34, 0.22, 0.24, PIPE_CONDUIT, wallYaw);
  m.box(px0, pipeY - 0.84, pz0, wallLen * 0.34, 0.20, 0.24, PIPE_IRON, wallYaw);
  for (let p = 0; p < 4; p++) {
    const [jx, jz] = at(-wallLen * 0.36 + p * (wallLen * 0.09), 0.30);
    m.box(jx, pipeY - 0.16, jz, 0.16, 0.34, 0.34, SLAB_CONCRETE, wallYaw);
  }

  // Recessed ventilation & mechanical plant room below the mezzanine on the earth face.
  const chamberW = Math.min(8.5, wallLen * 0.24);
  const chamberH = Math.min(2.1, Math.max(1.2, mezY - floorY - 0.8));
  const chamberY = floorY + 0.55;
  const [rx, rz] = at(-wallLen * 0.24, 0.16);
  m.box(rx, chamberY, rz, chamberW + 0.3, chamberH + 0.25, 0.16, SLAB_DARK, wallYaw);
  m.box(rx + inwardX * 0.12, chamberY + 0.10, rz + inwardZ * 0.12, chamberW, chamberH, 0.20, VENT_RECESS, wallYaw);
  // Warm interior work lamps lighting the plant chamber.
  for (const off of [-chamberW * 0.28, chamberW * 0.22]) {
    const [lx, lz] = at(-wallLen * 0.24 + off, 0.34);
    m.box(lx, chamberY + chamberH - 0.18, lz, 0.42, 0.10, 0.12, illuminated("#f2c87a"), wallYaw);
  }
  // Twin circular/octagonal tunnel exhaust fans on the right side of the plant room.
  for (const fanOff of [chamberW * 0.08, chamberW * 0.32]) {
    const [fx, fz] = at(-wallLen * 0.24 + fanOff, 0.30);
    const fanSize = Math.min(1.25, chamberH * 0.66);
    m.box(fx, chamberY + 0.24, fz, fanSize, fanSize, 0.16, VENT_RING, wallYaw);
    m.box(fx + inwardX * 0.08, chamberY + 0.34, fz + inwardZ * 0.08, fanSize * 0.78, fanSize * 0.78, 0.08, VENT_BLADE, wallYaw);
    m.box(fx + inwardX * 0.12, chamberY + 0.24 + fanSize * 0.42, fz + inwardZ * 0.12, fanSize * 0.22, fanSize * 0.22, 0.10, SLAB_CONCRETE, wallYaw);
  }
  // Vertical standpipes and safety railing on the left side of the plant room.
  for (const pipeOff of [-chamberW * 0.36, -chamberW * 0.22]) {
    const [px, pz] = at(-wallLen * 0.24 + pipeOff, 0.30);
    m.box(px, chamberY + 0.12, pz, 0.18, chamberH - 0.16, 0.18, PIPE_WATER, wallYaw);
    m.box(px + inwardX * 0.12, chamberY + chamberH * 0.46, pz + inwardZ * 0.12, 0.30, 0.30, 0.08, PIPE_VALVE, wallYaw);
  }
  const [gx, gz] = at(-wallLen * 0.24, 0.40);
  m.box(gx, chamberY + 0.56, gz, chamberW * 0.92, 0.06, 0.06, RAIL_SAFETY, wallYaw);
}

/**
 * Builds the tagged earth cross-section shell + surface street entrances for an underground station.
 * `city-cutaway.ts` splits this shell along the station's camera-facing walls so the near earth walls
 * fade open while the far earth section, concrete slabs, utilities and street entrances remain visible.
 */
export function buildUndergroundShell(station: DecodedUndergroundStation, id: string): CitySolids {
  const m = citySolids();
  m.tag(id);
  const t = stationTransform(station);
  const bottomY = GROUND_Y - metres(station.depthMetres);
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres);
  const totalH = GROUND_Y - bottomY;
  const strata = [
    { from: bottomY, h: totalH * 0.26, color: SOIL_BASE },
    { from: bottomY + totalH * 0.26, h: totalH * 0.26, color: SOIL_DEEP },
    { from: bottomY + totalH * 0.52, h: totalH * 0.26, color: SOIL_MID },
    { from: bottomY + totalH * 0.78, h: totalH * 0.22 - 0.14, color: SOIL_TOP },
  ];

  // Four outer earth retaining walls around the station footprint (thin outer faces that city-cutaway peels cleanly).
  const wallThick = 0.55;
  const walls: { center: [number, number]; len: number; yaw: number; inX: number; inZ: number }[] = [
    { center: t.toWorld(0, t.minV), len: t.spanU, yaw: station.yaw, inX: -t.sin, inZ: t.cos },
    { center: t.toWorld(0, t.maxV), len: t.spanU, yaw: station.yaw, inX: t.sin, inZ: -t.cos },
    { center: t.toWorld(t.minU, 0), len: t.spanV, yaw: station.yaw + Math.PI / 2, inX: t.cos, inZ: t.sin },
    { center: t.toWorld(t.maxU, 0), len: t.spanV, yaw: station.yaw + Math.PI / 2, inX: -t.cos, inZ: -t.sin },
  ];
  for (const w of walls) {
    for (const s of strata) {
      m.box(w.center[0], s.from, w.center[1], w.len, s.h, wallThick, s.color, w.yaw);
    }
    // Street-level concrete rim slab capping each earth retaining wall.
    m.box(w.center[0], GROUND_Y - 0.14, w.center[1], w.len + 0.1, 0.16, wallThick + 0.12, SLAB_CONCRETE, w.yaw);
    // Mezzanine-level concrete floor edge band along the earth section.
    m.box(w.center[0], mezY - 0.14, w.center[1], w.len + 0.06, 0.16, wallThick + 0.08, SLAB_DARK, w.yaw);
    drawEarthUtilities(m, w.center, w.yaw, w.len, w.inX, w.inZ, bottomY, mezY);
  }

  // Deep concrete foundation slab closing the bottom of the excavation pit cleanly (zero void leaks).
  m.box(t.cx, bottomY - 0.18, t.cz, t.spanU + 0.4, 0.22, t.spanV + 0.4, SOIL_BASE, station.yaw);

  // Mapped OSM street-level entrances on top of the station.
  const accent = station.signAccent ?? "#005aa0";
  for (const ent of station.entrances) drawStreetEntrance(m, ent, accent);

  return m;
}

// Pure layout solids for an underground station's earth cross-section shell, subsurface utilities,
// ventilation plant chamber and street-level entrance stairwells.
// Tagged with the station id so city-cutaway.ts peels the camera-facing earth walls away while keeping
// the far earth section, strata bands, utility conduits and concrete slabs visible around the open station.
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import type { DecodedStationEntrance, DecodedUndergroundStation } from "./city-transit-format.ts";
import { ENTRANCE_LEN, ENTRANCE_PAVILION, ENTRANCE_WID } from "./underground-entrance-dims.ts";

// Lit earth cross-section strata and concrete palette in the existing Noopolis architectural look.
const SUBBASE_SAND = "#dcd0b4";
const SOIL_TOP = "#d0b384";
const SEAM_SAND = "#e4d2ae";
const SOIL_MID = "#b58b60";
const SEAM_GRAVEL = "#8f6d4d";
const SOIL_DEEP = "#9d7652";
const SEAM_SILT = "#c6a47c";
const SOIL_BASE = "#856548";
const PIT_FLOOR = "#9c876e";
const SLAB_CONCRETE = "#cac6bc";
const SLAB_BAND = "#ada99f";
const PIPE_IRON = "#76808a";
const PIPE_CONDUIT = "#cf8a42";
const PIPE_WATER = "#4f90bc";
const PIPE_VALVE = "#ce4d3e";
const VENT_RECESS = "#7a6856";
const VENT_RING = "#535b63";
const VENT_BLADE = "#9aa3ac";
const RAIL_SAFETY = "#e2bc46";
const STAIR_STEP = "#969ba1";
const STAIR_WELL = "#3b4148";
const RAILING = "#424a52";
const SIGN_FACE = "#eef4fa";

const metres = (m: number): number => m / CITY_UNIT;

/** Draws an oriented box with bright, even architectural section-face lighting (no dark 0.68 side faces). */
function strataBox(
  m: CitySolids,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: Material,
  yaw: number,
): void {
  const hw = w / 2, hd = d / 2;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lx: number, ly: number, lz: number): Point => [x + c * lx - s * lz, ly, z + s * lx + c * lz];
  const b0 = pt(-hw, y, -hd), b1 = pt(hw, y, -hd), b2 = pt(hw, y, hd), b3 = pt(-hw, y, hd);
  const t0 = pt(-hw, y + h, -hd), t1 = pt(hw, y + h, -hd), t2 = pt(hw, y + h, hd), t3 = pt(-hw, y + h, hd);
  m.face([t0, t1, t2, t3], color, 1.0);
  m.face([b3, b2, t2, t3], color, 0.96);
  m.face([b0, b1, t1, t0], color, 0.94);
  m.face([b0, b3, t3, t0], color, 0.92);
  m.face([b1, b2, t2, t1], color, 0.92);
}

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
export function drawStreetEntrance(
  m: CitySolids,
  ent: DecodedStationEntrance,
  accent: string,
  tagId?: string,
): void {
  if (tagId) m.tag(tagId);
  const [x, z] = ent.at;
  const yaw = ent.yaw;
  const ux = Math.cos(yaw), uz = Math.sin(yaw);
  const vx = -uz, vz = ux;
  const pt = (u: number, v: number): [number, number] => [x + ux * u + vx * v, z + uz * u + vz * v];
  const len = ENTRANCE_LEN, wid = ENTRANCE_WID;
  // Granite street surround and recessed stairwell mouth with descending steps.
  m.box(x, GROUND_Y, z, len + 0.48, 0.12, wid + 0.48, "#d0cac0", yaw);
  m.box(x, GROUND_Y + 0.04, z, len, 0.08, wid, STAIR_WELL, yaw);
  for (let i = 0; i < 6; i++) {
    const u = -len * 0.38 + i * (len * 0.14);
    const [sx, sz] = pt(u, 0);
    m.box(sx, GROUND_Y + 0.05 - i * 0.04, sz, 0.30, 0.06, wid - 0.16, i % 2 ? STAIR_STEP : "#696e75", yaw);
  }
  // Perimeter dark steel railings along three sides (back + left + right; front open to street).
  const [bx, bz] = pt(len / 2 + 0.10, 0);
  m.box(bx, GROUND_Y + 0.12, bz, 0.10, 0.62, wid + 0.24, RAILING, yaw);
  for (const side of [-1, 1]) {
    const [sx, sz] = pt(0, side * (wid / 2 + 0.10));
    m.box(sx, GROUND_Y + 0.12, sz, len + 0.22, 0.62, 0.10, RAILING, yaw);
  }
  // Iconic illuminated sign gantry at the stairwell threshold.
  for (const side of [-1, 1]) {
    const [px, pz] = pt(-len * 0.36, side * (wid / 2 + 0.10));
    m.box(px, GROUND_Y + 0.12, pz, 0.11, 1.92, 0.11, RAILING, yaw);
  }
  const [gx, gz] = pt(-len * 0.36, 0);
  m.box(gx, GROUND_Y + 1.66, gz, 0.22, 0.48, wid + 0.44, accent, yaw);
  m.box(gx, GROUND_Y + 1.78, gz, 0.24, 0.24, wid * 0.64, illuminated(SIGN_FACE, true), yaw);
  // Step-free lift glass pavilion beside wheelchair-accessible entrances.
  if (ent.wheelchair) {
    const { along, offset, size } = ENTRANCE_PAVILION;
    const [lx, lz] = pt(along, wid / 2 + offset);
    m.box(lx, GROUND_Y + 0.06, lz, size, 1.78, size, "#94b8c8", yaw);
    m.box(lx, GROUND_Y + 1.84, lz, size + 0.08, 0.12, size + 0.08, RAILING, yaw);
    m.box(lx, GROUND_Y + 1.50, lz, size + 0.04, 0.18, size + 0.04, accent, yaw);
  }
  if (tagId) m.tag(null);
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
  wallThick: number,
): void {
  const [wx, wz] = wallCenter;
  const ux = Math.cos(wallYaw), uz = Math.sin(wallYaw);
  const inset0 = wallThick * 0.5;
  const at = (along: number, inset: number): [number, number] => [
    wx + ux * along + inwardX * (inset0 + inset),
    wz + uz * along + inwardZ * (inset0 + inset),
  ];

  // Utility pipe ducts running horizontally just below the street slab (water mains, power conduits & sewer pipes).
  const pipeY = GROUND_Y - metres(1.25);
  const [px0, pz0] = at(-wallLen * 0.22, 0.14);
  m.box(px0, pipeY - 0.14, pz0, wallLen * 0.34, 0.26, 0.26, PIPE_WATER, wallYaw);
  m.box(px0, pipeY - 0.48, pz0, wallLen * 0.34, 0.20, 0.22, PIPE_CONDUIT, wallYaw);
  m.box(px0, pipeY - 0.78, pz0, wallLen * 0.34, 0.18, 0.22, PIPE_IRON, wallYaw);
  for (let p = 0; p < 4; p++) {
    const [jx, jz] = at(-wallLen * 0.36 + p * (wallLen * 0.09), 0.16);
    m.box(jx, pipeY - 0.16, jz, 0.16, 0.32, 0.32, SLAB_CONCRETE, wallYaw);
  }

  // Recessed ventilation & mechanical plant room below the mezzanine on the earth face.
  const chamberW = Math.min(8.5, wallLen * 0.24);
  const chamberH = Math.min(2.0, Math.max(1.2, mezY - floorY - 0.8));
  const chamberY = floorY + 0.55;
  const [rx, rz] = at(-wallLen * 0.24, 0.08);
  m.box(rx, chamberY, rz, chamberW + 0.3, chamberH + 0.25, 0.16, SLAB_BAND, wallYaw);
  m.box(rx + inwardX * 0.10, chamberY + 0.10, rz + inwardZ * 0.10, chamberW, chamberH, 0.18, VENT_RECESS, wallYaw);
  for (const off of [-chamberW * 0.28, chamberW * 0.22]) {
    const [lx, lz] = at(-wallLen * 0.24 + off, 0.22);
    m.box(lx, chamberY + chamberH - 0.18, lz, 0.42, 0.10, 0.12, illuminated("#f2c87a"), wallYaw);
  }
  for (const fanOff of [chamberW * 0.08, chamberW * 0.32]) {
    const [fx, fz] = at(-wallLen * 0.24 + fanOff, 0.18);
    const fanSize = Math.min(1.25, chamberH * 0.66);
    m.box(fx, chamberY + 0.24, fz, fanSize, fanSize, 0.16, VENT_RING, wallYaw);
    m.box(fx + inwardX * 0.08, chamberY + 0.34, fz + inwardZ * 0.08, fanSize * 0.78, fanSize * 0.78, 0.08, VENT_BLADE, wallYaw);
    m.box(fx + inwardX * 0.12, chamberY + 0.24 + fanSize * 0.42, fz + inwardZ * 0.12, fanSize * 0.22, fanSize * 0.22, 0.10, SLAB_CONCRETE, wallYaw);
  }
  for (const pipeOff of [-chamberW * 0.36, -chamberW * 0.22]) {
    const [px, pz] = at(-wallLen * 0.24 + pipeOff, 0.18);
    m.box(px, chamberY + 0.12, pz, 0.18, chamberH - 0.16, 0.18, PIPE_WATER, wallYaw);
    m.box(px + inwardX * 0.12, chamberY + chamberH * 0.46, pz + inwardZ * 0.12, 0.30, 0.30, 0.08, PIPE_VALVE, wallYaw);
  }
  const [gx, gz] = at(-wallLen * 0.24, 0.26);
  m.box(gx, chamberY + 0.56, gz, chamberW * 0.92, 0.06, 0.06, RAIL_SAFETY, wallYaw);
}

/**
 * Builds the tagged earth cross-section shell for an underground station.
 * `city-cutaway.ts` splits this shell along the station's camera-facing walls so the near earth walls
 * fade open while the far earth section, geological strata bands, utilities and concrete level trims remain visible.
 */
export function buildUndergroundShell(station: DecodedUndergroundStation, id: string): CitySolids {
  const m = citySolids();
  m.tag(id);
  const t = stationTransform(station);
  const bottomY = GROUND_Y - metres(station.depthMetres);
  const mezY = GROUND_Y - metres(station.mezzanineDepthMetres);
  const totalH = GROUND_Y - bottomY;
  const subH = Math.min(0.32, totalH * 0.08);
  const earthTop = GROUND_Y - 0.16 - subH;
  const earthH = Math.max(0.4, earthTop - bottomY);

  // Warm geological strata bands with contrasting sand/gravel seams, lit cleanly like building section faces.
  const strata: readonly { from: number; h: number; color: string }[] = [
    { from: bottomY, h: earthH * 0.24, color: SOIL_BASE },
    { from: bottomY + earthH * 0.24, h: earthH * 0.04, color: SEAM_SILT },
    { from: bottomY + earthH * 0.28, h: earthH * 0.23, color: SOIL_DEEP },
    { from: bottomY + earthH * 0.51, h: earthH * 0.04, color: SEAM_GRAVEL },
    { from: bottomY + earthH * 0.55, h: earthH * 0.21, color: SOIL_MID },
    { from: bottomY + earthH * 0.76, h: earthH * 0.04, color: SEAM_SAND },
    { from: bottomY + earthH * 0.80, h: earthH * 0.20, color: SOIL_TOP },
    { from: earthTop, h: subH, color: SUBBASE_SAND },
  ];

  // Four outer earth retaining walls around the station footprint (thin enough to stay inside the rim, thick enough for section depth).
  const wallThick = 0.85;
  const walls: { center: [number, number]; len: number; yaw: number; inX: number; inZ: number }[] = [
    { center: t.toWorld(0, t.minV), len: t.spanU + wallThick, yaw: station.yaw, inX: -t.sin, inZ: t.cos },
    { center: t.toWorld(0, t.maxV), len: t.spanU + wallThick, yaw: station.yaw, inX: t.sin, inZ: -t.cos },
    { center: t.toWorld(t.minU, 0), len: t.spanV + wallThick, yaw: station.yaw + Math.PI / 2, inX: t.cos, inZ: t.sin },
    { center: t.toWorld(t.maxU, 0), len: t.spanV + wallThick, yaw: station.yaw + Math.PI / 2, inX: -t.cos, inZ: -t.sin },
  ];
  for (const w of walls) {
    for (const s of strata) {
      strataBox(m, w.center[0], s.from, w.center[1], w.len, s.h, wallThick, s.color, w.yaw);
    }
    // Street-level concrete rim curb capping each earth retaining wall.
    strataBox(m, w.center[0], GROUND_Y - 0.16, w.center[1], w.len + 0.12, 0.18, wallThick + 0.14, SLAB_CONCRETE, w.yaw);
    // Thin horizontal concrete floor-datum trims embedded in the retaining walls at each station level.
    for (const lvl of station.levels) {
      const ly = GROUND_Y - metres(lvl.depthMetres);
      if (ly <= bottomY + 0.2 || ly >= GROUND_Y - 0.3) continue;
      strataBox(m, w.center[0], ly - 0.10, w.center[1], w.len + 0.04, 0.11, wallThick + 0.08, SLAB_BAND, w.yaw);
    }
    drawEarthUtilities(m, w.center, w.yaw, w.len, w.inX, w.inZ, bottomY, mezY, wallThick);
  }

  // Lit compacted-earth foundation slab closing the bottom of the excavation pit cleanly.
  strataBox(m, t.cx, bottomY - 0.22, t.cz, t.spanU + 0.6, 0.24, t.spanV + 0.6, PIT_FLOOR, station.yaw);

  return m;
}

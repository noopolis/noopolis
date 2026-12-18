// Generic classical/ancient streetscape details on 48-unit detail tiles (terrain-aware, zero city names):
// - Twin carved cart wheel ruts (~1.35 m gauge) along basalt carriageways (`wheelRuts`);
// - Monolithic stone public street fountains (lacus) at street junctions (`streetFountains`);
// - Masonry thermopolium / taberna L-shaped street counters with inset terracotta dolia (`shopCounters`);
// - Red-ochre painted election notices (programmata) & painted shop signs on commercial walls (`electionNotices`).
// Basalt paving, raised crepidines, stepping stones, awnings, balconies and peristyles come from shared main modules.
import { streetSurvey } from "../layout/ancient-street-survey.ts";
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { SIDEWALK_WIDTH } from "../layout/city-map-way-width.ts";
import { hasCityPaintings } from "../layout/ancient-paintings-registry.ts";
import { cityDistrictAt, cityStreetscape } from "../layout/city-streetscape.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { hashOf, rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { block, post, seedAt, spots } from "./city-detail-parts.ts";
import { wayFrame, wayProfile } from "./city-detail-streets.ts";
import { Layer } from "./city-ground-layers.ts";
import type { DetailIndex, TileItems } from "./city-detail-index.ts";

const RUT_DARK = rgb("#2e2c31");
const FOUNTAIN_STONE = rgb("#9e9484");
const FOUNTAIN_CAP = rgb("#c8bda9");
const FOUNTAIN_WATER = rgb("#4a7d7b");
const COUNTER_PLASTER = rgb("#d8ccb4");
const COUNTER_TOP = rgb("#c4b59a");
const DOLIUM_RIM = rgb("#a85c3c");
const DOLIUM_INSIDE = rgb("#543b2a");
const NOTICE_PLASTER = rgb("#e6decb");
const NOTICE_RED = rgb("#9f3224");
const NOTICE_OCHRE = rgb("#b87b32");
const NOTICE_BLACK = rgb("#3b3430");
const SIGN_FRAME = rgb("#6b4a32");

// Roman cart wheel gauge (~1.35 m -> 0.5625 scene units; half-gauge = 0.28 units).
const RUT_HALF_GAUGE = 0.28;
const RUT_HALF_WIDTH = 0.036;
const RAISED_SIDEWALK_EXTRA = 0.085;

function inBox(x: number, z: number, box: readonly [number, number, number, number], pad = 0.6): boolean {
  return x >= box[0] + pad && x <= box[1] - pad && z >= box[2] + pad && z <= box[3] - pad;
}

/** Twin carved basalt cart wheel ruts along a carriageway segment, terrain-seated and clear of junctions. */
function drawWheelRuts(
  sink: BackdropSink,
  index: DetailIndex,
  a: Point2,
  b: Point2,
  along: Point2,
  normal: Point2,
  half: number,
  lift: number,
): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1.8 || half < 0.52) return;
  const trim = Math.min(0.65, len * 0.18);
  const ax = a[0] + along[0] * trim, az = a[1] + along[1] * trim;
  const bx = b[0] - along[0] * trim, bz = b[1] - along[1] * trim;
  const steps = Math.max(1, Math.ceil((len - trim * 2) / 3.5));
  const yBase = WAY_Y + 0.015 + lift;
  for (const side of [-1, 1] as const) {
    const off = side * Math.min(RUT_HALF_GAUGE, half * 0.48);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      const p0x = ax + (bx - ax) * t0 + normal[0] * off, p0z = az + (bz - az) * t0 + normal[1] * off;
      const p1x = ax + (bx - ax) * t1 + normal[0] * off, p1z = az + (bz - az) * t1 + normal[1] * off;
      const y0 = yBase + index.map.groundOffset(p0x, p0z);
      const y1 = yBase + index.map.groundOffset(p1x, p1z);
      const nx = normal[0] * RUT_HALF_WIDTH, nz = normal[1] * RUT_HALF_WIDTH;
      sink.quad(
        [p0x - nx, y0, p0z - nz],
        [p1x - nx, y1, p1z - nz],
        [p1x + nx, y1, p1z + nz],
        [p0x + nx, y0, p0z + nz],
        RUT_DARK,
        1,
      );
    }
  }
}

/** Monolithic stone public street fountain (lacus) with rectangular basin, turquoise water and carved spout stele. */
function drawStreetFountain(sink: BackdropSink, at: Point2, yaw: number, baseY: number): void {
  const [x, z] = at;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  block(sink, x, baseY, z, 0.72, 0.06, 0.62, FOUNTAIN_STONE, yaw);
  block(sink, x, baseY + 0.06, z, 0.62, 0.34, 0.52, FOUNTAIN_STONE, yaw);
  block(sink, x, baseY + 0.37, z, 0.66, 0.04, 0.56, FOUNTAIN_CAP, yaw);
  block(sink, x, baseY + 0.39, z, 0.48, 0.025, 0.38, FOUNTAIN_WATER, yaw);
  const sx = x - c * 0.28, sz = z - s * 0.28;
  block(sink, sx, baseY + 0.06, sz, 0.14, 0.56, 0.24, FOUNTAIN_CAP, yaw);
  post(sink, sx + c * 0.08, baseY + 0.44, sz + s * 0.08, 0.05, 0.05, FOUNTAIN_STONE);
}

/** Masonry L-shaped thermopolium / taberna street counter with travertine top and inset terracotta dolia mouths. */
function drawShopCounter(sink: BackdropSink, at: Point2, along: Point2, outN: Point2, yaw: number, baseY: number): void {
  const [x, z] = at;
  const [ux, uz] = along, [nx, nz] = outN;
  block(sink, x, baseY, z, 0.92, 0.38, 0.34, COUNTER_PLASTER, yaw);
  block(sink, x, baseY + 0.38, z, 0.96, 0.045, 0.38, COUNTER_TOP, yaw);
  for (const shift of [-0.28, 0, 0.28]) {
    const dx = x + ux * shift, dz = z + uz * shift;
    post(sink, dx, baseY + 0.425, dz, 0.16, 0.025, DOLIUM_RIM);
    post(sink, dx, baseY + 0.45, dz, 0.11, 0.012, DOLIUM_INSIDE);
  }
  const wx = x - ux * 0.36 - nx * 0.18, wz = z - uz * 0.36 - nz * 0.18;
  block(sink, wx, baseY, wz, 0.24, 0.38, 0.36, COUNTER_PLASTER, yaw);
}

/** Red-ochre painted election notice (programmata) or painted terracotta shop signboard on commercial facades. */
function drawFacadeNoticeOrSign(sink: BackdropSink, at: Point2, along: Point2, outN: Point2, seed: number, baseY: number): void {
  const [ux, uz] = along, [nx, nz] = outN;
  const light = wallLight(nx, nz);
  const px = at[0] + nx * 0.03, pz = at[1] + nz * 0.03;
  const px2 = px + nx * 0.015, pz2 = pz + nz * 0.015;
  if (seed % 3 === 0) {
    // Painted terracotta/ochre trade signboard (taberna emblem above counter height).
    const hw = 0.36, y0 = baseY + 0.86, y1 = baseY + 1.24;
    sink.quad(
      [px - ux * (hw + 0.04), y0 - 0.03, pz - uz * (hw + 0.04)], [px + ux * (hw + 0.04), y0 - 0.03, pz + uz * (hw + 0.04)],
      [px + ux * (hw + 0.04), y1 + 0.03, pz + uz * (hw + 0.04)], [px - ux * (hw + 0.04), y1 + 0.03, pz - uz * (hw + 0.04)],
      SIGN_FRAME, light,
    );
    sink.quad(
      [px2 - ux * hw, y0, pz2 - uz * hw], [px2 + ux * hw, y0, pz2 + uz * hw],
      [px2 + ux * hw, y1, pz2 + uz * hw], [px2 - ux * hw, y1, pz2 - uz * hw],
      NOTICE_OCHRE, light,
    );
    sink.quad(
      [px2 + nx * 0.01 - ux * 0.16, y0 + 0.08, pz2 + nz * 0.01 - uz * 0.16],
      [px2 + nx * 0.01 + ux * 0.16, y0 + 0.08, pz2 + nz * 0.01 + uz * 0.16],
      [px2 + nx * 0.01 + ux * 0.16, y1 - 0.08, pz2 + nz * 0.01 + uz * 0.16],
      [px2 + nx * 0.01 - ux * 0.16, y1 - 0.08, pz2 + nz * 0.01 - uz * 0.16],
      NOTICE_RED, light,
    );
    return;
  }
  // Whitewashed plaster dipinto field with red/black painted candidate inscription strokes (programmata).
  const hw = 0.42, y0 = baseY + 0.38, y1 = baseY + 0.78;
  sink.quad(
    [px - ux * hw, y0, pz - uz * hw], [px + ux * hw, y0, pz + uz * hw],
    [px + ux * hw, y1, pz + uz * hw], [px - ux * hw, y1, pz - uz * hw],
    NOTICE_PLASTER, light,
  );
  const ink = seed % 4 === 0 ? NOTICE_BLACK : NOTICE_RED;
  for (const [f0, f1, wFrac] of [[0.64, 0.82, 0.82], [0.28, 0.44, 0.62]] as const) {
    const rw = hw * wFrac, ry0 = y0 + (y1 - y0) * f0, ry1 = y0 + (y1 - y0) * f1;
    sink.quad(
      [px2 - ux * rw, ry0, pz2 - uz * rw], [px2 + ux * rw, ry0, pz2 + uz * rw],
      [px2 + ux * rw, ry1, pz2 + uz * rw], [px2 - ux * rw, ry1, pz2 - uz * rw],
      ink, light,
    );
  }
}

/** Draws enabled classical streetscape features (wheel ruts, fountains, shop counters, painted signs) for one tile. */
export function drawClassicalStreetscapeDetail(
  sink: BackdropSink,
  index: DetailIndex,
  items: TileItems,
): void {
  const cityId = index.map.city;
  const cfg = cityStreetscape(cityId);
  if (!cfg || !(cfg.wheelRuts || cfg.streetFountains || cfg.shopCounters || cfg.electionNotices)) return;
  const hasTerrain = index.map.hasTerrain;
  const roadLift = hasTerrain ? terrainLayerLift(Layer.main) : 0;
  const walkLift = (hasTerrain ? terrainLayerLift(Layer.sidewalk) : 0) + RAISED_SIDEWALK_EXTRA;
  const commercial = new Set(cfg.commercialDistricts ?? []);
  const box = items.box;
  const placedFountains: Point2[] = [];

  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!;
    if (way.flags & WAY_BRIDGE) continue;
    if (way.kind !== "main" && way.kind !== "street" && way.kind !== "pedestrian") continue;
    const line = index.wayLines[n]!;
    const profile = wayProfile(way);

    for (const i of segments) {
      const a = line.points[i]!, b = line.points[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 1.2) continue;
      const along: Point2 = [dx / len, dz / len];
      const normal: Point2 = [-along[1], along[0]];
      const yaw = Math.atan2(along[1], along[0]);
      const segSeed = seedAt(mx, mz, n);
      const district = cityDistrictAt(cityId, mx, mz);
      const busy = way.kind === "main" || commercial.has(district);

      if (cfg.wheelRuts && (way.kind === "main" || way.kind === "street")) {
        drawWheelRuts(sink, index, a, b, along, normal, profile.half, roadLift);
      }

      if (cfg.streetFountains && !streetSurvey(index.map) && (way.kind === "main" || way.kind === "street") && index.meetsNear(a[0], a[1], profile.half + 2.4)) {
        const side: 1 | -1 = segSeed % 2 === 0 ? 1 : -1;
        const fOff = profile.half + SIDEWALK_WIDTH + 0.42;
        const fx = a[0] + along[0] * 1.1 + normal[0] * side * fOff;
        const fz = a[1] + along[1] * 1.1 + normal[1] * side * fOff;
        const farEnough = placedFountains.every(([px, pz]) => Math.hypot(px - fx, pz - fz) > 18);
        const clearBuilding = !index.inBuilding(fx, fz)
          && !index.inBuilding(fx + normal[0] * side * 0.32, fz + normal[1] * side * 0.32);
        if (farEnough && inBox(fx, fz, box, 0.8) && clearBuilding) {
          drawStreetFountain(sink, [fx, fz], yaw, WALK_Y + walkLift + index.map.groundOffset(fx, fz));
          placedFountains.push([fx, fz]);
        }
      }

      if (cfg.shopCounters && busy && len >= 3.2) {
        for (const [t, k] of spots(line.at, i, 14, 5)) {
          const [at] = wayFrame(line, i, t);
          const side: 1 | -1 = (hashOf(n * 31 + k) & 1) === 0 ? 1 : -1;
          let wallDist = 0;
          for (const d of [SIDEWALK_WIDTH + 0.42, SIDEWALK_WIDTH + 0.65, SIDEWALK_WIDTH + 0.9, SIDEWALK_WIDTH + 1.15]) {
            const px = at[0] + normal[0] * side * (profile.half + d);
            const pz = at[1] + normal[1] * side * (profile.half + d);
            if (index.inBuilding(px, pz)) { wallDist = d; break; }
          }
          if (wallDist <= 0) continue;
          const off = profile.half + Math.max(SIDEWALK_WIDTH + 0.22, wallDist - 0.2);
          const cx = at[0] + normal[0] * side * off, cz = at[1] + normal[1] * side * off;
          if (!inBox(cx, cz, box, 0.9) || index.inBuilding(cx, cz) || index.meetsNear(cx, cz, 2.2)) continue;
          drawShopCounter(sink, [cx, cz], along, [-normal[0] * side, -normal[1] * side], yaw, WALK_Y + walkLift + index.map.groundOffset(cx, cz));
        }
      }

      if (cfg.electionNotices && !hasCityPaintings(cityId) && busy && len >= 2.6) {
        for (const [t, k] of spots(line.at, i, 11, 3.5)) {
          const [at] = wayFrame(line, i, t);
          const side: 1 | -1 = (hashOf(n * 17 + k) & 1) === 0 ? 1 : -1;
          let wallDist = 0;
          for (const d of [SIDEWALK_WIDTH + 0.1, SIDEWALK_WIDTH + 0.35, SIDEWALK_WIDTH + 0.65, SIDEWALK_WIDTH + 0.95]) {
            const px = at[0] + normal[0] * side * (profile.half + d);
            const pz = at[1] + normal[1] * side * (profile.half + d);
            if (index.inBuilding(px, pz)) { wallDist = d - 0.12; break; }
          }
          if (wallDist <= 0) continue;
          const ex = at[0] + normal[0] * side * (profile.half + wallDist);
          const ez = at[1] + normal[1] * side * (profile.half + wallDist);
          if (!inBox(ex, ez, box, 0.7)) continue;
          drawFacadeNoticeOrSign(sink, [ex, ez], along, [-normal[0] * side, -normal[1] * side], hashOf(n * 43 + k), WALK_Y + walkLift + index.map.groundOffset(ex, ez));
        }
      }
    }
  }
}

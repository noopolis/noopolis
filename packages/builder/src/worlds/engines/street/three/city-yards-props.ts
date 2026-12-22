// Draws active-yard small life props (tables, chairs, benches, bikes, kliko bins, clotheslines, planters)
// inside one 48-unit detail tile.
import { citySolids } from "../../../shared/layout/index.ts";
import { qualityProfile } from "../../../shared/three/index.ts";
import { parkedFiets } from "../layout/amsterdam-fiets.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import type { YardProp, YardRgb } from "../layout/city-map-yards.ts";
import { hashOf, rgb, type BackdropSink } from "./city-backdrop-sink.ts";
import { appendFaces, beam, block } from "./city-detail-parts.ts";

const WOOD_TABLE = rgb("#7d5e42");
const WOOD_DARK = rgb("#523e2d");
const IRON_DARK = rgb("#2c302e");
const BIN_DARK = rgb("#323638");
const BIN_GREEN = rgb("#2e4633");
const TERRACOTTA = rgb("#94553b");
const SOIL_DARK = rgb("#3b2e23");
const PLANTER_LEAF = rgb("#2a4023");
const LINE_COLOR = rgb("#a9a49c");
const LAUNDRY: readonly YardRgb[] = [rgb("#d2cec6"), rgb("#6e8294"), rgb("#9a6558"), rgb("#59685d")];

function drawYardProp(sink: BackdropSink, prop: YardProp, y: number, seed: number): void {
  const [x, z] = prop.at;
  const yaw = prop.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
  const rot = (u: number, v: number): [number, number] => [x + c * u - s * v, z + s * u + c * v];

  if (prop.kind === "table") {
    const tw = 0.56, td = 0.36, th = 0.31;
    block(sink, x, y + th, z, tw, 0.032, td, WOOD_TABLE, yaw);
    for (const lu of [-tw * 0.42, tw * 0.42]) {
      for (const lv of [-td * 0.4, td * 0.4]) {
        const [lx, lz] = rot(lu, lv);
        block(sink, lx, y, lz, 0.03, th, 0.03, WOOD_DARK, yaw);
      }
    }
    const chairs = 2 + (hashOf(seed) % 3);
    const spots: [number, number, number][] = [
      [0, td * 0.74, yaw],
      [0, -td * 0.74, yaw + Math.PI],
      [tw * 0.68, 0, yaw - Math.PI / 2],
      [-tw * 0.68, 0, yaw + Math.PI / 2],
    ];
    for (let i = 0; i < chairs; i++) {
      const [cu, cv, cyaw] = spots[i]!;
      const [cx, cz] = rot(cu, cv);
      block(sink, cx, y + 0.18, cz, 0.17, 0.025, 0.17, WOOD_TABLE, cyaw);
      block(sink, cx, y, cz, 0.03, 0.18, 0.15, WOOD_DARK, cyaw);
      const bx = cx - Math.sin(cyaw) * 0.075, bz = cz + Math.cos(cyaw) * 0.075;
      block(sink, bx, y + 0.2, bz, 0.17, 0.16, 0.025, WOOD_TABLE, cyaw);
    }
    return;
  }

  if (prop.kind === "bench") {
    for (const u of [-0.25, 0.25]) {
      const [lx, lz] = rot(u, 0);
      block(sink, lx, y, lz, 0.04, 0.18, 0.18, IRON_DARK, yaw);
    }
    block(sink, x, y + 0.18, z, 0.68, 0.03, 0.2, WOOD_TABLE, yaw);
    const [bx, bz] = rot(0, -0.09);
    block(sink, bx, y + 0.22, bz, 0.68, 0.13, 0.025, WOOD_TABLE, yaw);
    return;
  }

  if (prop.kind === "bikes") {
    const solids = citySolids();
    const count = 1 + (hashOf(seed) % 3);
    for (let k = 0; k < count; k++) {
      const [bx, bz] = rot((k - (count - 1) * 0.5) * 0.3, 0);
      parkedFiets(solids, bx, y, bz, yaw + ((hashOf(seed + k * 13) % 20) - 10) * 0.01);
    }
    appendFaces(sink, solids.faces);
    return;
  }

  if (prop.kind === "bins") {
    for (let k = 0; k < 2; k++) {
      const [bx, bz] = rot((k - 0.5) * 0.27, 0);
      block(sink, bx, y, bz, 0.22, 0.39, 0.24, BIN_DARK, yaw);
      block(sink, bx, y + 0.39, bz, 0.23, 0.035, 0.25, k === 0 ? BIN_GREEN : BIN_DARK, yaw);
    }
    return;
  }

  if (prop.kind === "clothesline") {
    const span = 1.15, h = 0.78;
    const [ax, az] = rot(-span * 0.5, 0), [bx, bz] = rot(span * 0.5, 0);
    beam(sink, [ax, y, az], [ax, y + h, az], 0.022, IRON_DARK);
    beam(sink, [bx, y, bz], [bx, y + h, bz], 0.022, IRON_DARK);
    beam(sink, [ax, y + h - 0.03, az], [bx, y + h - 0.03, bz], 0.008, LINE_COLOR);
    const pieces = 2 + (hashOf(seed) % 2);
    for (let k = 0; k < pieces; k++) {
      const u = (k - (pieces - 1) * 0.5) * 0.28;
      const [px, pz] = rot(u, 0);
      const col = LAUNDRY[hashOf(seed + k * 23) % LAUNDRY.length]!;
      block(sink, px, y + h - 0.26, pz, 0.17, 0.21, 0.02, col, yaw);
    }
    return;
  }

  // Terracotta planter box with dark soil and low evergreen foliage cushion.
  block(sink, x, y, z, 0.36, 0.18, 0.28, TERRACOTTA, yaw);
  block(sink, x, y + 0.17, z, 0.3, 0.03, 0.22, SOIL_DARK, yaw);
  block(sink, x, y + 0.19, z, 0.24, 0.12, 0.18, PLANTER_LEAF, yaw);
}

/** Draws indexed active-yard props inside one 48-unit detail tile (skipped on low-tier phones). */
export function drawYardProps(
  sink: BackdropSink,
  map: CityMap,
  propIndices: readonly number[],
  low = typeof window !== "undefined" && qualityProfile().tier === "low",
): void {
  const yards = map.yards;
  if (!yards || !propIndices.length || low) return;
  for (const idx of propIndices) {
    const prop = yards.props[idx];
    if (!prop) continue;
    const [x, z] = prop.at;
    const lift = map.hasTerrain ? map.groundOffset(x, z) : 0;
    drawYardProp(sink, prop, WALK_Y + lift, idx * 41 + 19);
  }
}

/** Draws active-yard small life props inside a square bounds (used by tests and standalone callers). */
export function drawYardDetail(
  sink: BackdropSink,
  map: CityMap,
  square: readonly [number, number, number, number],
  low = typeof window !== "undefined" && qualityProfile().tier === "low",
): void {
  const yards = map.yards;
  if (!yards || !yards.props.length || low) return;
  const [l, r, n, f] = square;
  for (let i = 0; i < yards.props.length; i++) {
    const prop = yards.props[i]!;
    const [x, z] = prop.at;
    if (x < l || x >= r || z < n || z >= f) continue;
    const lift = map.hasTerrain ? map.groundOffset(x, z) : 0;
    drawYardProp(sink, prop, WALK_Y + lift, i * 41 + 19);
  }
}

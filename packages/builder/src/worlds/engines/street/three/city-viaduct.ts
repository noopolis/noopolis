// Tokyo elevated railway viaducts with gado-shita shops beneath (Yurakucho and Kanda brick arches).
// Draws Meiji-era red-brick viaduct retaining walls, granite coping, riveted steel plate-girder bridge beams
// over cross streets, and recessed izakaya shopfronts with warm glowing windows, noren curtains, neon/wooden
// signboards and strings of glowing amber and red chochin paper lanterns along the outer corridor flanks.
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { GROUND_Y, TRACK_Y, VIADUCT_DECK_THICK, WALK_Y } from "../layout/city-map-levels.ts";
import { viaductShopCorridorAt } from "../layout/city-streetscape.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { drawChochinQuad, signQuad } from "./city-backdrop-neon.ts";
import { lerp2, spots } from "./city-detail-parts.ts";
import type { DetailIndex, Line, Owned } from "./city-detail-index.ts";
import { RAIL_VIADUCT_DECK_HALF } from "./city-rail-viaduct.ts";

// Align gado-shita brick viaduct walls directly with the elevated viaduct deck edge (just outside to avoid z-fighting).
export const TOKYO_VIADUCT_WALL_OFF = RAIL_VIADUCT_DECK_HALF + 0.02;
const SHOP_WALL_OFF = TOKYO_VIADUCT_WALL_OFF + 0.04;
const SHOP_PROBE_OFF = TOKYO_VIADUCT_WALL_OFF + 0.50;

const BRICK = rgb("#8b4636");
const BRICK_DARK = rgb("#6c3528");
const GRANITE = rgb("#c7c2b8");
const GIRDER = rgb("#46505a");
const GIRDER_RIB = rgb("#2e353d");
const CANOPY = rgb("#32373d");
const TIMBER = rgb("#524032");
const NOREN_INDIGO = rgb("#1c2e4d");
const NOREN_RED = rgb("#b83226");
const NOREN_CREAM = rgb("#eae2cf");
const CRATE_RED = rgb("#b83c2c");
const SHOP_GLOW = rgb("#ffe39c");
const SIGN_COLORS: readonly Rgb[] = [
  rgb("#fff6de"), // warm illuminated kanji signboard
  rgb("#ff9c33"), // amber yakitori sign
  rgb("#ff4034"), // vermilion izakaya sign
  rgb("#36e88e"), // green yokocho sign
  rgb("#ffe24a"), // bright yellow signboard
];
const LANTERN_AMBER = rgb("#ffaa33");
const LANTERN_RED = rgb("#f03a24");

function railFrame(line: Line, i: number, t: number): [Point2, Point2, Point2] {
  const a = line.points[i]!, b = line.points[i + 1]!;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  const along: Point2 = [dx / len, dz / len];
  return [lerp2(a, b, t), along, [-along[1], along[0]]];
}

function isOuterSide(index: DetailIndex, self: number, at: Point2, normal: Point2, side: 1 | -1): boolean {
  const px = at[0] + normal[0] * side * 2.1, pz = at[1] + normal[1] * side * 2.1;
  return !index.nearest(px, pz, 1.5, (items) => items.rails, index.railLines, (line) => line !== self && index.rails[line]!.kind === "rail");
}

/** Emits a thin shaded quad panel aligned to along=(ux,uz) and outward normal=(nx,nz). */
function panel(
  sink: BackdropSink,
  cx: number, cz: number, ux: number, uz: number, nx: number, nz: number,
  halfW: number, y0: number, y1: number, color: Rgb,
): void {
  const ax = cx - ux * halfW, az = cz - uz * halfW;
  const bx = cx + ux * halfW, bz = cz + uz * halfW;
  sink.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], color, wallLight(nx, nz));
}

/** Draws one recessed gado-shita izakaya bay tucked against the outer brick viaduct wall. */
function drawGadoshitaBay(
  sink: BackdropSink,
  facades: FacadeSink,
  at: Point2,
  along: Point2,
  outN: Point2,
  seed: number,
): void {
  const [ux, uz] = along, [nx, nz] = outN;
  const h = hashOf(seed);
  // Wall face sits flush against the brick viaduct retaining wall aligned with the deck edge.
  const wallOff = SHOP_WALL_OFF;
  const wx = at[0] + nx * wallOff, wz = at[1] + nz * wallOff;
  const bayHalf = 1.25;

  // Brick arch piers framing the shop niche.
  for (const s of [-bayHalf, bayHalf]) {
    const px = wx + ux * s, pz = wz + uz * s;
    panel(sink, px + nx * 0.09, pz + nz * 0.09, ux, uz, nx, nz, 0.22, WALK_Y, WALK_Y + 1.42, BRICK_DARK);
  }
  // Brick spandrel lintel above the arch opening.
  panel(sink, wx + nx * 0.09, wz + nz * 0.09, ux, uz, nx, nz, bayHalf + 0.22, WALK_Y + 1.18, WALK_Y + 1.44, BRICK);

  // Warm glowing izakaya/ramen shopfront window recessed inside the brick arch.
  const gOff = wallOff + 0.06;
  signQuad(
    facades,
    at[0] + nx * gOff - ux * (bayHalf - 0.20), at[1] + nz * gOff - uz * (bayHalf - 0.20),
    at[0] + nx * gOff + ux * (bayHalf - 0.20), at[1] + nz * gOff + uz * (bayHalf - 0.20),
    WALK_Y + 0.14, WALK_Y + 1.06, SHOP_GLOW,
  );

  // Projecting corrugated tin/timber eave canopy over the alley sidewalk.
  const eaveDepth = 0.72;
  const ax = wx - ux * bayHalf, az = wz - uz * bayHalf;
  const bx = wx + ux * bayHalf, bz = wz + uz * bayHalf;
  sink.quad(
    [ax, WALK_Y + 1.22, az], [bx, WALK_Y + 1.22, bz],
    [bx + nx * eaveDepth, WALK_Y + 1.04, bz + nz * eaveDepth], [ax + nx * eaveDepth, WALK_Y + 1.04, az + nz * eaveDepth],
    CANOPY, 0.92,
  );

  // Split noren cloth curtains hanging across the shopfront.
  const norenCol = h % 3 === 0 ? NOREN_INDIGO : h % 3 === 1 ? NOREN_RED : NOREN_CREAM;
  const nOff = wallOff + 0.36;
  for (const u of [-0.54, 0, 0.54]) {
    panel(sink, at[0] + nx * nOff + ux * u, at[1] + nz * nOff + uz * u, ux, uz, nx, nz, 0.22, WALK_Y + 0.64, WALK_Y + 1.04, norenCol);
  }

  // Framed glowing horizontal gado-shita fascia signboard (like Yurakucho Sanchoku Yokocho).
  const signCol = SIGN_COLORS[h % SIGN_COLORS.length]!;
  const sOff = wallOff + eaveDepth + 0.02;
  panel(sink, at[0] + nx * (sOff - 0.02), at[1] + nz * (sOff - 0.02), ux, uz, nx, nz, bayHalf - 0.04, WALK_Y + 1.02, WALK_Y + 1.44, CANOPY);
  signQuad(
    facades,
    at[0] + nx * sOff - ux * (bayHalf - 0.12), at[1] + nz * sOff - uz * (bayHalf - 0.12),
    at[0] + nx * sOff + ux * (bayHalf - 0.12), at[1] + nz * sOff + uz * (bayHalf - 0.12),
    WALK_Y + 1.06, WALK_Y + 1.40, signCol,
  );

  // Three glowing paper lanterns (chochin) hung beneath the canopy edge.
  const lOff = wallOff + eaveDepth * 0.88;
  for (const s of [-0.82, 0, 0.82]) {
    const col = ((h + Math.round(s)) & 1) === 0 ? LANTERN_AMBER : LANTERN_RED;
    drawChochinQuad(
      facades,
      at[0] + nx * lOff + ux * s, at[1] + nz * lOff + uz * s,
      ux, uz, nx, nz, WALK_Y + 0.66, WALK_Y + 1.02, 0.125, col,
    );
  }

  // Outdoor izakaya table and beer-crate stools tucked on the alley edge.
  if ((h & 2) === 0) {
    const tx = at[0] + nx * (wallOff + 0.72), tz = at[1] + nz * (wallOff + 0.72);
    sink.quad(
      [tx - ux * 0.28 - nx * 0.16, WALK_Y + 0.28, tz - uz * 0.28 - nz * 0.16],
      [tx + ux * 0.28 - nx * 0.16, WALK_Y + 0.28, tz + uz * 0.28 - nz * 0.16],
      [tx + ux * 0.28 + nx * 0.16, WALK_Y + 0.28, tz + uz * 0.28 + nz * 0.16],
      [tx - ux * 0.28 + nx * 0.16, WALK_Y + 0.28, tz - uz * 0.28 + nz * 0.16],
      TIMBER, 1,
    );
    panel(sink, tx + ux * 0.34, tz + uz * 0.34, ux, uz, nx, nz, 0.10, WALK_Y, WALK_Y + 0.18, CRATE_RED);
  }
}

/** Draws Meiji-era brick viaduct arches, steel bridge girders and gado-shita shops along Tokyo's Yurakucho and Kanda rail corridors. */
export function drawTokyoViaducts(
  sink: BackdropSink,
  facades: FacadeSink,
  index: DetailIndex,
  rails: readonly Owned[],
): void {
  const elev = cityRailElevation(index.map);

  for (const { line: n, segments } of rails) {
    const rail = index.rails[n]!;
    if (rail.kind !== "rail") continue;
    const line = index.railLines[n]!;
    const bridge = !!(rail.flags & WAY_BRIDGE);
    const mapRailIdx = index.railMapIndices[n]!;

    for (const i of segments) {
      const a = line.points[i]!, b = line.points[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const corridor = viaductShopCorridorAt(index.map.city, mx, mz);
      if (!corridor) continue;
      const ya = elev.railYAt(mapRailIdx, a[0], a[1]), yb = elev.railYAt(mapRailIdx, b[0], b[1]);
      if (Math.min(ya, yb) <= TRACK_Y + 0.5) continue;
      const wallTopA = ya + 0.35, wallTopB = yb + 0.35;
      const copingTopA = wallTopA + 0.10, copingTopB = wallTopB + 0.10;
      const girderBotA = ya - VIADUCT_DECK_THICK - 0.06, girderBotB = yb - VIADUCT_DECK_THICK - 0.06;

      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const along: Point2 = [dx / len, dz / len];
      const normal: Point2 = [-along[1], along[0]];
      const crossesRoad = !!index.nearestRoad(mx, mz, 2.2);

      for (const side of [1, -1] as const) {
        if (!isOuterSide(index, n, [mx, mz], normal, side)) continue;
        const nx = normal[0] * side, nz = normal[1] * side;
        const off = TOKYO_VIADUCT_WALL_OFF;
        const ax = a[0] + nx * off, az = a[1] + nz * off;
        const bx = b[0] + nx * off, bz = b[1] + nz * off;
        const light = wallLight(nx, nz);

        if (bridge && crossesRoad) {
          // Riveted steel plate-girder viaduct parapet spanning cleanly overhead across a cross street.
          sink.quad([ax, girderBotA, az], [bx, girderBotB, bz], [bx, wallTopB + 0.14, bz], [ax, wallTopA + 0.14, az], GIRDER, light);
          sink.quad([ax, wallTopA + 0.14, az], [bx, wallTopB + 0.14, bz], [bx - nx * 0.14, wallTopB + 0.14, bz - nz * 0.14],
            [ax - nx * 0.14, wallTopA + 0.14, az - nz * 0.14], GIRDER_RIB, 1);
        } else {
          // Meiji red-brick viaduct retaining wall with pale granite coping band.
          sink.quad([ax, GROUND_Y, az], [bx, GROUND_Y, bz], [bx, wallTopB, bz], [ax, wallTopA, az], BRICK, light);
          sink.quad([ax, wallTopA, az], [bx, wallTopB, bz], [bx, copingTopB, bz], [ax, copingTopA, az], GRANITE, light);
          sink.quad([ax, copingTopA, az], [bx, copingTopB, bz], [bx - nx * 0.16, copingTopB, bz - nz * 0.16],
            [ax - nx * 0.16, copingTopA, az - nz * 0.16], GRANITE, 1);
        }

        // Gado-shita brick-arch izakaya shopfronts tucked along the viaduct flank (skipping road crossings & buildings).
        if (!crossesRoad) {
          for (const [t, k] of spots(line.at, i, 2.8, 1.4)) {
            const [at] = railFrame(line, i, t);
            const probeX = at[0] + nx * SHOP_PROBE_OFF, probeZ = at[1] + nz * SHOP_PROBE_OFF;
            if (index.inBuilding(probeX, probeZ)) continue;
            if (index.nearestRoad(probeX, probeZ, 0.85)) continue;
            drawGadoshitaBay(sink, facades, at, along, [nx, nz], n * 97 + k * 13 + (side > 0 ? 1 : 2));
          }
        }
      }
    }
  }
}

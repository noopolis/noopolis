// Tokyo street-level detail on 48-unit detail tiles: precast concrete utility poles (denchu) with transformers
// and dense bundled overhead wires on back streets, glowing roadside vending machines (jidohanbaiki), narrow
// yokocho alleys strung with glowing chochin paper lanterns, crisp white tubular pedestrian guardrails,
// parked mamachari bicycle clusters, and Yurakucho/Kanda gado-shita brick viaduct shops.
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { isBuriedCableZone, tokyoZoneAt } from "../layout/tokyo-building-kind.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { drawChochinQuad, signQuad } from "./city-backdrop-neon.ts";
import { beam, block, post, seedAt, spots } from "./city-detail-parts.ts";
import { wayFrame, wayProfile } from "./city-detail-streets.ts";
import type { DetailIndex, Line, TileItems } from "./city-detail-index.ts";
import { drawTokyoViaducts } from "./tokyo-viaduct.ts";

const POLE_CONCRETE = rgb("#8f8e8b");
const POLE_STEEL = rgb("#3a3f45");
const TRANSFORMER = rgb("#757b81");
const WIRE_BLACK = rgb("#1e2024");
const GUARDRAIL = rgb("#dfe3e8");
const GUARDRAIL_POST = rgb("#c3c8ce");
const VENDING_BODY = rgb("#eef1f4");
const VENDING_GLOW = rgb("#e8f6ff");
const VENDING_ACCENTS: readonly Rgb[] = [rgb("#d6362c"), rgb("#1d68b8"), rgb("#21884c"), rgb("#e08b22")];
const LANTERN_AMBER = rgb("#ffaa33");
const LANTERN_RED = rgb("#f03a24");
const YOKOCHO_SIGN: readonly Rgb[] = [rgb("#2ee88a"), rgb("#ffe047"), rgb("#ff483b"), rgb("#ff9c33")];
const BIKE_FRAMES: readonly Rgb[] = [rgb("#d8e0e6"), rgb("#2a5d8a"), rgb("#b83a34"), rgb("#4f7d52"), rgb("#3c4045")];
const BIKE_WHEEL = rgb("#24282c");
const LAMP_LED: Rgb = [0.93, 0.96, -1 - 1.0]; // negative blue triggers emissive glow in sceneInkShader

const POLE_HEIGHT = 3.22; // ~7.7 m, safely under detail ceiling (GROUND_Y + 3.6)

/** Concrete Tokyo utility pole (denchu) with steel crossarms, optional transformer drum and pole lamp. */
function drawDenchu(
  sink: BackdropSink,
  at: Point2,
  along: Point2,
  normal: Point2,
  side: 1 | -1,
  seed: number,
): void {
  const [px, pz] = at;
  const [ux, uz] = along;
  const nx = normal[0] * side, nz = normal[1] * side;
  const yaw = Math.atan2(uz, ux);

  // Tapered grey concrete pole shaft.
  post(sink, px, WALK_Y, pz, 0.14, POLE_HEIGHT, POLE_CONCRETE);
  // Two horizontal steel crossarms perpendicular to the street.
  for (const h of [POLE_HEIGHT - 0.12, POLE_HEIGHT - 0.36]) {
    block(sink, px, WALK_Y + h, pz, 0.065, 0.065, 0.92, POLE_STEEL, yaw);
  }
  // Cylindrical pole-mounted transformer drum on every second pole.
  if (seed % 2 === 0) {
    block(sink, px - nx * 0.20, WALK_Y + POLE_HEIGHT - 1.06, pz - nz * 0.20, 0.26, 0.38, 0.26, TRANSFORMER, yaw);
  }
  // Compact curved street-lamp arm mounted mid-pole toward the street.
  const lx = px - nx * 0.38, lz = pz - nz * 0.38, ly = WALK_Y + 2.25;
  beam(sink, [px, ly, pz], [lx, ly + 0.06, lz], 0.036, POLE_STEEL);
  post(sink, lx, ly + 0.01, lz, 0.13, 0.06, LAMP_LED);

  // Lateral service-drop wires angling from the pole toward the adjacent building eaves (lean quads).
  const dropX = px + nx * 1.55, dropZ = pz + nz * 1.55;
  for (const [y0, y1] of [[WALK_Y + POLE_HEIGHT - 0.52, WALK_Y + 2.38], [WALK_Y + POLE_HEIGHT - 0.66, WALK_Y + 2.24]] as const) {
    sink.quad([px, y0 - 0.015, pz], [dropX, y1 - 0.015, dropZ], [dropX, y1 + 0.015, dropZ], [px, y0 + 0.015, pz], WIRE_BLACK, 0.85);
  }
}

/** Draws dense multi-strand overhead black cables running along a street segment (lean quad ribbons). */
function drawOverheadWires(
  sink: BackdropSink,
  a: Point2,
  b: Point2,
  normal: Point2,
  side: 1 | -1,
  offset: number,
): void {
  const nx = normal[0] * side, nz = normal[1] * side;
  const ax = a[0] + nx * offset, az = a[1] + nz * offset;
  const bx = b[0] + nx * offset, bz = b[1] + nz * offset;
  // Two high-voltage lines on upper crossarm + lower crossarm lines + thick bundled telecom cable (1 quad each).
  const strands: readonly [lat: number, h: number, size: number][] = [
    [-0.32, POLE_HEIGHT - 0.10, 0.032],
    [0.32, POLE_HEIGHT - 0.10, 0.032],
    [-0.22, POLE_HEIGHT - 0.34, 0.034],
    [0.22, POLE_HEIGHT - 0.34, 0.034],
    [0.0, POLE_HEIGHT - 0.58, 0.052],
  ];
  for (const [lat, h, size] of strands) {
    const ox = nx * lat, oz = nz * lat, y = WALK_Y + h, r = size * 0.5;
    sink.quad([ax + ox - nx * r, y, az + oz - nz * r], [bx + ox - nx * r, y, bz + oz - nz * r],
      [bx + ox + nx * r, y, bz + oz + nz * r], [ax + ox + nx * r, y, az + oz + nz * r], WIRE_BLACK, 1);
    sink.quad([ax + ox, y - r, az + oz], [bx + ox, y - r, bz + oz],
      [bx + ox, y + r, bz + oz], [ax + ox, y + r, az + oz], WIRE_BLACK, 0.8);
  }
}

/** Roadside glowing Japanese beverage vending machine (jidohanbaiki), 1 or 2 machines side by side. */
function drawVendingCluster(
  sink: BackdropSink,
  facades: FacadeSink,
  at: Point2,
  along: Point2,
  outN: Point2,
  seed: number,
): void {
  const [ux, uz] = along, [nx, nz] = outN;
  const yaw = Math.atan2(uz, ux);
  const count = seed % 3 === 0 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const shift = count === 2 ? (i === 0 ? -0.23 : 0.23) : 0;
    const x = at[0] + ux * shift, z = at[1] + uz * shift;
    const accent = VENDING_ACCENTS[(seed + i) % VENDING_ACCENTS.length]!;
    // White cabinet body + brand top header.
    block(sink, x, WALK_Y, z, 0.40, 0.78, 0.28, VENDING_BODY, yaw);
    block(sink, x, WALK_Y + 0.66, z, 0.41, 0.12, 0.29, accent, yaw);
    // Bright cool-white 6500K emissive product display panel facing the street.
    const fx = x + nx * 0.15, fz = z + nz * 0.15;
    signQuad(
      facades,
      fx - ux * 0.16, fz - uz * 0.16,
      fx + ux * 0.16, fz + uz * 0.16,
      WALK_Y + 0.28, WALK_Y + 0.62, VENDING_GLOW,
    );
  }
}

/** White-silver tubular Tokyo pedestrian guardrail (gadoraeru) along a sidewalk edge (lean quad ribbons). */
function drawGuardrail(
  sink: BackdropSink,
  a: Point2,
  b: Point2,
  normal: Point2,
  side: 1 | -1,
  offset: number,
): void {
  const nx = normal[0] * side, nz = normal[1] * side;
  const ax = a[0] + nx * offset, az = a[1] + nz * offset;
  const bx = b[0] + nx * offset, bz = b[1] + nz * offset;
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1.2) return;
  const light = wallLight(nx, nz), ux = (bx - ax) / len, uz = (bz - az) / len;
  // Twin horizontal white-silver rails (2 quads instead of 48-vert beams).
  sink.quad([ax, WALK_Y + 0.32, az], [bx, WALK_Y + 0.32, bz], [bx, WALK_Y + 0.36, bz], [ax, WALK_Y + 0.36, az], GUARDRAIL, light);
  sink.quad([ax, WALK_Y + 0.18, az], [bx, WALK_Y + 0.18, bz], [bx, WALK_Y + 0.22, bz], [ax, WALK_Y + 0.22, az], GUARDRAIL, light);
  const posts = Math.max(2, Math.round(len / 1.6));
  for (let k = 0; k <= posts; k++) {
    const t = k / posts, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
    sink.quad([px - ux * 0.02, WALK_Y, pz - uz * 0.02], [px + ux * 0.02, WALK_Y, pz + uz * 0.02],
      [px + ux * 0.02, WALK_Y + 0.36, pz + uz * 0.02], [px - ux * 0.02, WALK_Y + 0.36, pz - uz * 0.02], GUARDRAIL_POST, light);
  }
}

/** Compact row of parked Tokyo mamachari bicycles (low-poly frames + wheels + rack rail). */
function drawBicycleCluster(
  sink: BackdropSink,
  at: Point2,
  along: Point2,
  normal: Point2,
  seed: number,
): void {
  const [ux, uz] = along, [nx, nz] = normal;
  const count = 3 + (seed % 3);
  const span = (count - 1) * 0.28;
  // Low silver wheel-clamp bar on the pavement.
  beam(
    sink,
    [at[0] - ux * (span / 2 + 0.12), WALK_Y + 0.08, at[1] - uz * (span / 2 + 0.12)],
    [at[0] + ux * (span / 2 + 0.12), WALK_Y + 0.08, at[1] + uz * (span / 2 + 0.12)],
    0.028, GUARDRAIL_POST,
  );
  const light = wallLight(ux, uz);
  for (let k = 0; k < count; k++) {
    const u = (k - (count - 1) / 2) * 0.28;
    const bx = at[0] + ux * u, bz = at[1] + uz * u;
    const frame = BIKE_FRAMES[(seed + k) % BIKE_FRAMES.length]!;
    // Front & rear wheel silhouettes + upright frame/basket bar (lean quads).
    sink.quad(
      [bx - nx * 0.24, WALK_Y, bz - nz * 0.24], [bx - nx * 0.04, WALK_Y, bz - nz * 0.04],
      [bx - nx * 0.04, WALK_Y + 0.24, bz - nz * 0.04], [bx - nx * 0.24, WALK_Y + 0.24, bz - nz * 0.24],
      BIKE_WHEEL, light,
    );
    sink.quad(
      [bx + nx * 0.04, WALK_Y, bz + nz * 0.04], [bx + nx * 0.24, WALK_Y, bz + nz * 0.24],
      [bx + nx * 0.24, WALK_Y + 0.24, bz + nz * 0.24], [bx + nx * 0.04, WALK_Y + 0.24, bz + nz * 0.04],
      BIKE_WHEEL, light,
    );
    sink.quad(
      [bx - nx * 0.16, WALK_Y + 0.16, bz - nz * 0.16], [bx + nx * 0.16, WALK_Y + 0.30, bz + nz * 0.16],
      [bx + nx * 0.16, WALK_Y + 0.36, bz + nz * 0.16], [bx - nx * 0.16, WALK_Y + 0.22, bz - nz * 0.16],
      frame, light,
    );
  }
}

/** Narrow yokocho back-alley overhead strings of glowing amber and red chochin paper lanterns. */
function drawYokochoLanterns(
  sink: BackdropSink,
  facades: FacadeSink,
  line: Line,
  i: number,
  half: number,
  seed: number,
): void {
  const a = line.points[i]!, b = line.points[i + 1]!;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1.2) return;
  const along: Point2 = [dx / len, dz / len];
  const normal: Point2 = [-along[1], along[0]];
  const wireY = WALK_Y + 1.58;

  // Overhead wire string running down the narrow alley (lean quad).
  sink.quad([a[0], wireY - 0.014, a[1]], [b[0], wireY - 0.014, b[1]], [b[0], wireY + 0.014, b[1]], [a[0], wireY + 0.014, a[1]], WIRE_BLACK, 0.85);

  for (const [t, k] of spots(line.at, i, 2.2, 1.1)) {
    const [at] = wayFrame(line, i, t);
    const col = ((seed + k) & 1) === 0 ? LANTERN_AMBER : LANTERN_RED;
    const sway = (k % 2 === 0 ? 1 : -1) * Math.min(0.28, half * 0.35);
    drawChochinQuad(
      facades,
      at[0] + normal[0] * sway, at[1] + normal[1] * sway,
      along[0], along[1], normal[0], normal[1],
      wireY - 0.32, wireY - 0.04, 0.10, col,
    );
  }

  // Glowing yokocho entrance gate banner on select alley mouths.
  if (i === 0 && seed % 3 === 0) {
    const w = Math.min(1.15, Math.max(0.75, half * 1.1));
    const col = YOKOCHO_SIGN[seed % YOKOCHO_SIGN.length]!;
    signQuad(
      facades,
      a[0] - normal[0] * w, a[1] - normal[1] * w,
      a[0] + normal[0] * w, a[1] + normal[1] * w,
      wireY + 0.04, wireY + 0.44, col,
    );
    signQuad(
      facades,
      a[0] + normal[0] * w, a[1] + normal[1] * w,
      a[0] - normal[0] * w, a[1] - normal[1] * w,
      wireY + 0.04, wireY + 0.44, col,
    );
  }
}

/** Draws all Tokyo-specific street-level details for one 48-unit detail tile. */
export function drawTokyoDetail(
  sink: BackdropSink,
  facades: FacadeSink,
  index: DetailIndex,
  items: TileItems,
): void {
  drawTokyoViaducts(sink, facades, index, items.rails);

  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!;
    if (way.flags & WAY_BRIDGE) continue;
    const line = index.wayLines[n]!;
    const profile = wayProfile(way);
    const isBackstreet = way.kind === "street" || way.kind === "service";
    const isAlley = way.kind === "pedestrian" || (way.kind === "service" && profile.half <= 1.25) ||
      (way.kind === "footway" && profile.half <= 0.65) || (way.kind === "street" && profile.half <= 0.95);
    const poleSide: 1 | -1 = n % 2 === 0 ? 1 : -1;

    for (const i of segments) {
      const a = line.points[i]!, b = line.points[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const zone = tokyoZoneAt(mx, mz);
      if (zone === "kokyo") continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const along: Point2 = [dx / len, dz / len];
      const normal: Point2 = [-along[1], along[0]];
      const segSeed = seedAt(mx, mz, n);

      // 1. Concrete utility poles (denchu) + dense overhead wires on non-buried back streets.
      if (isBackstreet && !isBuriedCableZone(mx, mz)) {
        const poleOff = profile.half + 0.24;
        const midProbeX = mx + normal[0] * poleSide * poleOff, midProbeZ = mz + normal[1] * poleSide * poleOff;
        if (!index.inBuilding(midProbeX, midProbeZ) && !index.nearQuay(midProbeX, midProbeZ, 0.7)) {
          drawOverheadWires(sink, a, b, normal, poleSide, poleOff);
          for (const [t, k] of spots(line.at, i, 10.5, 4.0)) {
            const [at] = wayFrame(line, i, t);
            const px = at[0] + normal[0] * poleSide * poleOff, pz = at[1] + normal[1] * poleSide * poleOff;
            if (index.inBuilding(px, pz) || index.nearQuay(px, pz, 0.7)) continue;
            drawDenchu(sink, [px, pz], along, normal, poleSide, hashOf(n * 41 + k));
          }
        }
      }

      // 2. White-silver tubular pedestrian guardrails along main and busy streets (clear of junctions).
      if ((way.kind === "main" || (way.kind === "street" && profile.half >= 1.15)) && len >= 2.2) {
        if (!index.meetsNear(mx, mz, profile.half + 2.4)) {
          const railOff = profile.half + 0.14;
          for (const side of [1, -1] as const) {
            const rx = mx + normal[0] * side * railOff, rz = mz + normal[1] * side * railOff;
            if (!index.inBuilding(rx, rz) && !index.nearQuay(rx, rz, 0.7)) {
              drawGuardrail(sink, a, b, normal, side, railOff);
            }
          }
        }
      }

      // 3. Narrow yokocho alleys with overhead strings of glowing amber & red chochin paper lanterns.
      if (isAlley && (zone === "ginza" || zone === "kanda" || zone === "nihonbashi" || zone === "ningyocho")) {
        if (hashOf(n) % 3 !== 0) {
          drawYokochoLanterns(sink, facades, line, i, profile.half, hashOf(n * 19 + i));
        }
      }

      // 4. Roadside glowing vending machines (jidohanbaiki) tucked on sidewalk edges.
      if ((isBackstreet || way.kind === "pedestrian") && zone !== "marunouchi") {
        const vSide: 1 | -1 = -poleSide as 1 | -1;
        const vOff = profile.half + 0.42;
        for (const [t, k] of spots(line.at, i, 17, 7)) {
          const [at] = wayFrame(line, i, t);
          const vx = at[0] + normal[0] * vSide * vOff, vz = at[1] + normal[1] * vSide * vOff;
          if (index.inBuilding(vx, vz) || index.nearQuay(vx, vz, 0.9) || index.meetsNear(vx, vz, 1.8)) continue;
          drawVendingCluster(sink, facades, [vx, vz], along, [-normal[0] * vSide, -normal[1] * vSide], hashOf(n * 53 + k));
        }
      }

      // 5. Parked mamachari bicycle clusters along backstreets and station approaches.
      if (isBackstreet && segSeed % 4 === 0) {
        const bSide: 1 | -1 = segSeed % 8 < 4 ? 1 : -1;
        const bOff = profile.half + 0.38;
        const bx = mx + normal[0] * bSide * bOff, bz = mz + normal[1] * bSide * bOff;
        if (!index.inBuilding(bx, bz) && !index.nearQuay(bx, bz, 0.9) && !index.meetsNear(bx, bz, 2.4)) {
          drawBicycleCluster(sink, [bx, bz], along, normal, segSeed);
        }
      }
    }
  }
}

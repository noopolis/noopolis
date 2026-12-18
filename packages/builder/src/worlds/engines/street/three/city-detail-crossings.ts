// Crossings and traffic signals at their mapped points. Where a point lies at a junction, what it draws moves out to
// the junction's mouths (city-junction-cores.ts): a zebra square across the arm it stands on, just past the kerb
// returns and between the kerbs; signals a stop line across the lanes coming in on each arm they govern, behind the
// arm's crossing, with a signal head on the kerb beside it. Away from junctions both stand where they are mapped.
import { streetSurvey } from "../layout/ancient-street-survey.ts";
import { WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { cityDriveSide } from "../layout/city-traffic-config.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { surfaceOf } from "../../../shared/three/index.ts";
import { rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { beam, block } from "./city-detail-parts.ts";
import { streetProp } from "./street-kit.ts";
import { SIDEWALK_Y, wayProfile } from "./city-detail-streets.ts";
import { groundPalette, Layer } from "./city-ground-layers.ts";
import { insideRing, type CoreArm, type JunctionCore } from "./city-junction-cores.ts";
import { cityPalette, type DetailPalette } from "./city-palettes.ts";

const SIGNAL_POLE = rgb("#2d302f"), SIGNAL_HEAD = rgb("#1b1d1c"), RED = rgb("#e0392c"), AMBER = rgb("#6a5120"), GREEN = rgb("#2a5a3a"), GO = rgb("#39d16a");
const TENJI = rgb("#f2c900");
// Stripes and the gaps between them across the road, how far the outer stripes keep from the kerb, and the room
// left between a junction's mouth and its crossing, and between a crossing and its stop line.
const STRIPE = 0.2, STRIPE_STEP = 0.4, KERB_CLEAR = 0.12, MOUTH_CLEAR = 0.15, STOP_CLEAR = 0.34, STOP_WIDTH = 0.08;

/** Where a crossing stands: its middle, the way's direction there, the carriageway's half-width and paint height,
 *  whether the way is one-way (along `along`), how far its stripes reach along the road, and the junction arm it was
 *  moved to, if any. */
export interface CrossingFrame {
  centre: Point2;
  along: Point2;
  half: number;
  paint: number;
  oneway: boolean;
  halfLen: number;
  arm?: { core: JunctionCore; index: number };
}

const halfLength = (d: DetailPalette): number => (d.style === "tokyo" ? 0.85 : 0.55);

// The arm of a core a point lies on: the one heading most nearly towards it, or along `along` at the very middle.
function armToward(core: JunctionCore, p: Point2, along: Point2): number {
  const dx = p[0] - core.at[0], dz = p[1] - core.at[1], d = Math.hypot(dx, dz);
  let best = 0, score = -Infinity;
  core.arms.forEach(({ heading: [hx, hz] }, i) => {
    const s = d > 0.3 ? (hx * dx + hz * dz) / d : Math.abs(hx * along[0] + hz * along[1]);
    if (s > score) { score = s; best = i; }
  });
  return best;
}

// A spot a distance out along a core's arm, with the way's direction there.
function onArm(core: JunctionCore, index: number, distance: number): { at: Point2; arm: CoreArm; along: Point2 } {
  const arm = core.arms[index]!, [hx, hz] = arm.heading;
  return { at: [core.at[0] + hx * distance, core.at[1] + hz * distance], arm, along: arm.forward ? [hx, hz] : [-hx, -hz] };
}

// How far a crossing reaches each way from its kerb-to-kerb middle: as far as the way's ground does wherever its
// stripes and stop bars stand, where it tapers or bends beneath them.
function narrowest(index: DetailIndex, line: number, [x, z]: Point2, [dx, dz]: Point2, halfLen: number): number {
  const reach = halfLen + STOP_CLEAR + STOP_WIDTH, points = index.wayLines[line]!.points;
  let half = Infinity;
  for (const s of [-1, -0.5, 0, 0.5, 1]) {
    const cx = x + dx * s * reach, cz = z + dz * s * reach, h = index.groundHalf(line, cx, cz);
    // A stripe's end straight across from here, measured against the way's own middle line.
    for (const w of [-1, 1]) {
      const ex = cx - dz * w * h, ez = cz + dx * w * h;
      let d = Infinity;
      for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i]!, b = points[i + 1]!, sx = b[0] - a[0], sz = b[1] - a[1], length2 = sx * sx + sz * sz || 1;
        const t = Math.max(0, Math.min(1, ((ex - a[0]) * sx + (ez - a[1]) * sz) / length2));
        d = Math.min(d, Math.hypot(ex - a[0] - sx * t, ez - a[1] - sz * t));
      }
      half = Math.min(half, h - Math.max(0, d - h));
    }
  }
  return half;
}

/** Where the crossing mapped at a point is drawn, or null where no carriageway is near or no room is left on its arm:
 *  a crossing reaching into a junction moves out along its arm to just past the mouth, its stripes shortened to fit
 *  before the next junction. */
export function crossingFrame(index: DetailIndex, at: Point2, halfLen: number): CrossingFrame | null {
  const road = index.nearestRoad(at[0], at[1], 2.2);
  if (!road) return null;
  const profile = wayProfile(index.ways[road.line]!), cores = index.junctionCores;
  const frame: CrossingFrame = { centre: road.foot, along: road.along, half: narrowest(index, road.line, road.foot, road.along, halfLen),
    paint: profile.paint, oneway: profile.oneway, halfLen };
  // Room for the stop bars a crossing may carry beyond its stripes.
  const touched = corners({ ...frame, halfLen: halfLen + STOP_CLEAR + STOP_WIDTH }).map(([x, z]) => cores.coreAt(x, z)).find((core) => !!core);
  if (!touched) return frame;
  const k = armToward(touched, road.foot, road.along);
  for (const fit of [1, 0.75, 0.5]) {
    const length = halfLen * fit, distance = touched.mouths[k]! + MOUTH_CLEAR + length;
    const { at, arm, along } = onArm(touched, k, distance);
    // The arm's street runs on under the moved crossing, clear of the next junction; the crossing sits square on it.
    const under = index.nearestRoad(at[0], at[1], arm.effectiveHalf), dot = under ? under.along[0] * along[0] + under.along[1] * along[1] : 0;
    if (!under || Math.abs(dot) < 0.97) return null;
    const moved: CrossingFrame = { centre: under.foot, along: dot > 0 ? under.along : [-under.along[0], -under.along[1]],
      half: narrowest(index, under.line, under.foot, under.along, length),
      paint: profile.paint, oneway: arm.profile.oneway, halfLen: length, arm: { core: touched, index: k } };
    if (!corners(moved).some(([x, z]) => cores.inside(x, z))) return moved;
  }
  return null;
}

// The four corners and the middle of a crossing's paint.
function corners({ centre: [cx, cz], along: [dx, dz], half, halfLen }: CrossingFrame): Point2[] {
  return [[cx, cz], ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]): Point2 => [cx + dx * u! * halfLen - dz * w! * half, cz + dz * u! * halfLen + dx * w! * half])];
}

// The side of the road traffic moving in a direction keeps to (city-traffic-config.ts: right is (-dz, dx)).
const laneSide = (city: string, [dx, dz]: Point2): Point2 => (cityDriveSide(city) === "left" ? [dz, -dx] : [-dz, dx]);

// A bar of paint from `u0` to `u1` along a frame and `w0` to `w1` across it (along the normal (-dz, dx)).
function bar(ground: GroundSink, { centre: [cx, cz], along: [dx, dz], paint }: CrossingFrame, u0: number, u1: number, w0: number, w1: number,
  color: Rgb, surface: number, y = paint): void {
  const p = (u: number, w: number): [number, number, number] => [cx + dx * u - dz * w, y, cz + dz * u + dx * w];
  ground.quad(Layer.paint, p(u0, w0), p(u1, w0), p(u1, w1), p(u0, w1), color, surface);
}

// The stretch across the road (as [w0, w1]) the traffic reaching a bar at `u` keeps to: all of it on a one-way road
// whose traffic comes that way, none where it goes the other way, else the half on its side.
function approachLanes(city: string, frame: CrossingFrame, u: number): [number, number] | null {
  const toward: Point2 = u > 0 ? [-frame.along[0], -frame.along[1]] : frame.along, inset = 0.06;
  if (frame.oneway) return u > 0 ? null : [-frame.half + inset, frame.half - inset];
  const [nx, nz] = laneSide(city, toward), sign = nx * -frame.along[1] + nz * frame.along[0] > 0 ? 1 : -1;
  return sign > 0 ? [inset, frame.half - inset] : [-frame.half + inset, -inset];
}

/** A zebra across the road, or raised stepping stones for historical skins. */
export function drawCrossing(sink: BackdropSink, ground: GroundSink, index: DetailIndex, at: Point2, d: DetailPalette): void {
  if (streetSurvey(index.map)) return;
  const city = index.map.city, frame = crossingFrame(index, at, halfLength(d));
  if (!frame) return;
  const { centre: [cx, cz], along: [dx, dz], half, halfLen } = frame, yaw = Math.atan2(dz, dx);
  if (cityPalette(city).crossingStyle === "stepping-stones") {
    const lift = index.map.hasTerrain ? terrainLayerLift(Layer.main) : 0;
    const stoneColor = d.style === "classical" ? rgb("#8a857e") : d.kerb;
    // Raised oval/chamfered Roman stepping stones (pondera) spaced with cart-wheel ruts between them.
    const usable = Math.max(0.6, half * 2 - 0.7);
    const stones = Math.max(2, Math.min(4, Math.round(usable / 0.85)));
    for (let k = 0; k < stones; k++) {
      const v = stones === 1 ? 0 : -usable * 0.42 + (usable * 0.84 * k) / (stones - 1);
      const sx = cx - dz * v, sz = cz + dx * v;
      const sy = WAY_Y + lift + index.map.groundOffset(sx, sz);
      block(sink, sx, sy, sz, 0.44, 0.14, 0.28, stoneColor, yaw);
      block(sink, sx, sy + 0.14, sz, 0.36, 0.03, 0.22, d.kerb, yaw);
    }
    return;
  }
  const { color: paint, surface: paintSurface } = groundPalette(city).paint, surface = surfaceOf(paintSurface);
  // Whole stripes only, centred between the kerbs.
  const stripes = Math.max(1, Math.floor((2 * (half - KERB_CLEAR) + STRIPE_STEP - STRIPE) / STRIPE_STEP));
  const first = -((stripes - 1) * STRIPE_STEP + STRIPE) / 2;
  for (let k = 0; k < stripes; k++) bar(ground, frame, -halfLen, halfLen, first + k * STRIPE_STEP, first + k * STRIPE_STEP + STRIPE, paint, surface);
  if (d.style !== "tokyo") return;
  // Stop bars ahead of the crossing for the traffic coming to it (only the one away from a junction's mouth), and
  // yellow tenji tactile strips at both sidewalk approaches.
  const outward = !frame.arm ? 0 : frame.arm.core.arms[frame.arm.index]!.heading[0] * dx + frame.arm.core.arms[frame.arm.index]!.heading[1] * dz > 0 ? 1 : -1;
  for (const side of [-1, 1] as const) {
    const lanes = approachLanes(city, frame, side);
    if (lanes && (!outward || side === outward)) bar(ground, frame, side * (halfLen + STOP_CLEAR) - 0.06, side * (halfLen + STOP_CLEAR) + 0.06, lanes[0], lanes[1], paint, surface);
    const w = side * (half + 0.24);
    bar(ground, frame, -halfLen, halfLen, w - 0.11, w + 0.11, TENJI, surface, SIDEWALK_Y + 0.002);
  }
}

/** Traffic signals: at a junction a stop line and a signal head for each arm they govern, elsewhere both where mapped. */
export function drawSignals(sink: BackdropSink, ground: GroundSink, index: DetailIndex, at: Point2, seed: number, d: DetailPalette): void {
  const road = index.nearestRoad(at[0], at[1], 3);
  if (!road) return;
  const city = index.map.city, profile = wayProfile(index.ways[road.line]!), { color: paint, surface: paintSurface } = groundPalette(city).paint;
  const surface = surfaceOf(paintSurface);
  const core = index.junctionCores.coreAt(road.foot[0], road.foot[1])
    ?? index.junctionCores.near(road.foot[0] - 3, road.foot[0] + 3, road.foot[1] - 3, road.foot[1] + 3)
      .find((c) => !c.link && Math.hypot(road.foot[0] - c.at[0], road.foot[1] - c.at[1]) < Math.max(...c.mouths) + 3);
  if (!core) {
    const half = index.groundHalf(road.line, ...road.foot);
    const frame: CrossingFrame = { centre: road.foot, along: road.along, half, paint: profile.paint, oneway: profile.oneway, halfLen: 0 };
    bar(ground, frame, -STOP_WIDTH / 2, STOP_WIDTH / 2, -half + 0.06, half - 0.06, paint, surface);
    for (const side of [1, -1] as const) signalHead(sink, frame, 0, side, seed, d);
    return;
  }
  const middle = Math.hypot(road.foot[0] - core.at[0], road.foot[1] - core.at[1]) < 0.5;
  const arms = middle ? core.arms.map((_, i) => i) : [armToward(core, road.foot, road.along)];
  const halfLen = halfLength(d);
  for (const k of arms) {
    const arm = core.arms[k]!;
    if (!arm.profile.drivable || (arm.profile.oneway && arm.forward)) continue;
    const crossing = crossingOn(index, core, k, halfLen), behind = crossing ? 2 * crossing.halfLen + STOP_CLEAR : 0;
    const distance = core.mouths[k]! + MOUTH_CLEAR + behind + STOP_WIDTH / 2;
    if (distance + STOP_WIDTH > arm.segLen) continue;
    // Framed facing into the junction.
    const [hx, hz] = arm.heading, centre: Point2 = [core.at[0] + hx * distance, core.at[1] + hz * distance];
    const under = index.nearestRoad(centre[0], centre[1], arm.effectiveHalf);
    const frame: CrossingFrame = { centre, along: [-hx, -hz], half: under ? index.groundHalf(under.line, ...centre) : arm.effectiveHalf,
      paint: profile.paint, oneway: arm.profile.oneway, halfLen: 0 };
    // The traffic coming in runs along the frame, as if from behind a bar at negative u.
    const lanes = approachLanes(city, frame, -1);
    if (!lanes) continue;
    // An arm that runs straight into the next junction of a pair has its stop line at the pair's outer mouth.
    const w = (lanes[0] + lanes[1]) / 2, mid: Point2 = [frame.centre[0] + hz * w, frame.centre[1] - hx * w];
    if (index.junctionCores.near(mid[0], mid[0], mid[1], mid[1]).some((c) => c !== core && insideRing(c.ring, mid[0], mid[1]))) continue;
    bar(ground, frame, -STOP_WIDTH / 2, STOP_WIDTH / 2, lanes[0], lanes[1], paint, surface);
    signalHead(sink, frame, 0, lanes[0] > 0 ? 1 : -1, seed + k, d);
  }
}

// The mapped crossing drawn on a core's arm, if any.
function crossingOn(index: DetailIndex, core: JunctionCore, k: number, halfLen: number): CrossingFrame | null {
  const { at } = onArm(core, k, core.mouths[k]! + MOUTH_CLEAR + halfLen);
  for (const items of index.around(at[0], at[1]))
    for (const item of items.furniture) {
      if (item.kind !== "crossing" || Math.hypot(item.at[0] - at[0], item.at[1] - at[1]) > core.mouths[k]! + 6) continue;
      const frame = crossingFrame(index, item.at, halfLen);
      if (frame?.arm?.core === core && frame.arm.index === k) return frame;
    }
  return null;
}

// A signal pole and head on the kerb at `u` along a frame, on the side `side` of it, its lamps facing the traffic.
function signalHead(sink: BackdropSink, frame: CrossingFrame, u: number, side: 1 | -1, seed: number, d: DetailPalette): void {
  const { centre: [cx, cz], along: [dx, dz], half } = frame, yaw = Math.atan2(dz, dx), red = seed % 2 === 0;
  const pole = d.style === "tokyo" ? d.signalPole : SIGNAL_POLE, head = d.style === "tokyo" ? d.signalHead : SIGNAL_HEAD;
  const w = side * (half + 0.22), x = cx + dx * u - dz * w, z = cz + dz * u + dx * w, top = WALK_Y + 1.15;
  if (streetProp(sink, red ? "red-signal" : "green-signal", x, WALK_Y, z, yaw + side * Math.PI / 2)) return;
  beam(sink, [x, WALK_Y, z], [x, top + 0.32, z], 0.04, pole);
  if (d.style === "tokyo") {
    // Horizontal Japanese 3-lens shingo head on a cantilever arm over the carriageway.
    const armX = x + dz * side * 0.45, armZ = z - dx * side * 0.45;
    beam(sink, [x, top + 0.24, z], [armX, top + 0.24, armZ], 0.03, pole);
    block(sink, armX, top + 0.14, armZ, 0.1, 0.13, 0.38, head, yaw);
    const face = side * 0.055, lx = armX - dx * face, lz = armZ - dz * face;
    for (const [k, color] of [[-1, red ? GREEN : GO], [0, AMBER], [1, red ? RED : AMBER]] as const)
      block(sink, lx - dz * k * 0.11, top + 0.17, lz + dx * k * 0.11, 0.02, 0.07, 0.07, color, yaw);
    return;
  }
  block(sink, x, top, z, 0.09, 0.34, 0.11, head, yaw);
  // The lamps face the traffic coming along the road on this side.
  const face = side * 0.06, lx = x - dx * face, lz = z - dz * face;
  for (const [k, color] of [[2, red ? RED : AMBER], [1, AMBER], [0, red ? GREEN : GO]] as const)
    block(sink, lx, top + 0.04 + k * 0.1, lz, 0.02, 0.07, 0.07, color, yaw);
}
